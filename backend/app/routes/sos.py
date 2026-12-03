from datetime import datetime, timezone
import os
import secrets
from typing import Any, List, Optional
from fastapi import APIRouter, BackgroundTasks, Body, Depends, File, HTTPException, Request, UploadFile, status
from fastapi.responses import FileResponse
from app.config import get_settings
from app.db import get_db
from app.models import BatteryAlertRequest, SOSLocationUpdate, SOSStartRequest, SOSStopRequest
from app.security import enforce_rate_limit, get_current_user
from app.services.email_service import dispatch_safe_emails, dispatch_sos_emails
from app.services.messages import (
    build_battery_low_message,
    build_safe_stopped_message,
    build_sos_sms_message,
)
from app.services.places import fetch_nearby_places
from app.services.sms import send_bulk_sms

router = APIRouter(prefix="/sos", tags=["sos"])


def _serialize_contact_short(c: dict) -> dict:
    return {
        "contact_id": c["contact_id"],
        "name": c["name"],
        "phone": c.get("phone"),
        "email": c.get("email"),
        "relation": c.get("relation", ""),
        "is_primary": bool(c.get("is_primary", False)),
    }


def _serialize_event_summary(ev: dict) -> dict:
    created_at = ev["created_at"]
    stopped_at = ev.get("stopped_at")
    duration_sec = None
    if stopped_at and created_at:
        c_ts = created_at.replace(tzinfo=timezone.utc) if created_at.tzinfo is None else created_at
        s_ts = stopped_at.replace(tzinfo=timezone.utc) if stopped_at.tzinfo is None else stopped_at
        duration_sec = max(0, int((s_ts - c_ts).total_seconds()))

    return {
        "event_id": ev["event_id"],
        "active": bool(ev.get("active", False)),
        "is_test": bool(ev.get("is_test", False)),
        "lost_signal": bool(ev.get("lost_signal", False)),
        "source": ev.get("source", "manual"),
        "created_at": created_at,
        "stopped_at": stopped_at,
        "duration_seconds": duration_sec,
        "last_location": ev.get("last_location"),
        "trail": ev.get("trail", []),
        "nearest_police": ev.get("nearest_police"),
        "responses": ev.get("responses", []),
        "audio_count": len(ev.get("audio_files", [])),
    }


@router.post("", status_code=status.HTTP_201_CREATED)
async def start_sos(
    payload: SOSStartRequest,
    background_tasks: BackgroundTasks,
    request: Request,
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict:
    """Start an SOS event, save snapshot + nearest police, and trigger Twilio SMS + Email in background."""
    user_id = current_user["user_id"]
    enforce_rate_limit("sos_start", user_id, max_requests=15, window_seconds=3600)

    # Idempotent check for offline queue retries
    if payload.client_event_id:
        existing = await db.sos_events.find_one(
            {"user_id": user_id, "client_event_id": payload.client_event_id}
        )
        if existing:
            settings = get_settings()
            tracking_url = f"{settings.PUBLIC_BASE_URL.rstrip('/')}/track/{existing['event_id']}"
            contacts = await db.contacts.find({"user_id": user_id}).to_list(length=10)
            contacts.sort(key=lambda c: (0 if c.get("is_primary") else 1))
            last_loc = existing.get("last_location") or {}
            msg = build_sos_sms_message(
                user=current_user,
                lat=last_loc.get("lat"),
                lng=last_loc.get("lng"),
                tracking_url=tracking_url,
                nearest_police=existing.get("nearest_police"),
                is_test=bool(existing.get("is_test", False)),
                location_unavailable=last_loc.get("lat") is None,
                location_is_last_known=payload.location_is_last_known,
            )
            return {
                "event_id": existing["event_id"],
                "tracking_url": tracking_url,
                "alert_message": msg,
                "nearest_police": existing.get("nearest_police"),
                "contacts": [_serialize_contact_short(c) for c in contacts],
                "is_test": bool(existing.get("is_test", False)),
                "created_at": existing["created_at"],
            }

    settings = get_settings()
    now = payload.triggered_at or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)

    lat = payload.lat
    lng = payload.lng
    is_last_known = payload.location_is_last_known
    if (lat is None or lng is None) and current_user.get("last_lat") is not None:
        lat = current_user.get("last_lat")
        lng = current_user.get("last_lng")
        is_last_known = True

    nearest_police = None
    if lat is not None and lng is not None:
        places = await fetch_nearby_places(lat, lng, category="police")
        if places:
            nearest_police = places[0]
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {"last_lat": lat, "last_lng": lng, "last_location_at": now}},
        )

    contacts = await db.contacts.find({"user_id": user_id}).to_list(length=10)
    contacts.sort(key=lambda c: (0 if c.get("is_primary") else 1))

    event_id = secrets.token_urlsafe(24)
    tracking_url = f"{settings.PUBLIC_BASE_URL.rstrip('/')}/track/{event_id}"

    loc_entry = {"lat": lat, "lng": lng, "ts": now} if lat is not None and lng is not None else None
    event_doc = {
        "event_id": event_id,
        "user_id": user_id,
        "client_event_id": payload.client_event_id,
        "is_test": payload.is_test,
        "active": True,
        "lost_signal": False,
        "followup_email_sent": False,
        "source": "manual",
        "battery_level": payload.battery_level,
        "profile_snapshot": {
            "name": current_user.get("name"),
            "phone": current_user.get("phone"),
            "father_name": current_user.get("father_name"),
            "mother_name": current_user.get("mother_name"),
            "permanent_address": current_user.get("permanent_address"),
            "blood_group": current_user.get("blood_group"),
            "medical_notes": current_user.get("medical_notes"),
            "language": current_user.get("language", "en"),
        },
        "last_location": loc_entry,
        "trail": [loc_entry] if loc_entry else [],
        "nearest_police": nearest_police,
        "audio_files": [],
        "responses": [],
        "created_at": now,
        "last_location_at": now if loc_entry else None,
        "stopped_at": None,
    }
    await db.sos_events.insert_one(event_doc)

    alert_message = build_sos_sms_message(
        user=current_user,
        lat=lat,
        lng=lng,
        tracking_url=tracking_url,
        nearest_police=nearest_police,
        is_test=payload.is_test,
        location_unavailable=(lat is None or lng is None),
        location_is_last_known=is_last_known,
    )

    if payload.is_test:
        sms_targets = [current_user["phone"]] if current_user.get("phone") else []
    else:
        sms_targets = [c["phone"] for c in contacts if c.get("phone")]

    background_tasks.add_task(send_bulk_sms, sms_targets, alert_message)
    background_tasks.add_task(
        dispatch_sos_emails,
        current_user,
        contacts,
        lat,
        lng,
        tracking_url,
        nearest_police,
        payload.is_test,
        False,
        is_last_known,
        None,
    )

    return {
        "event_id": event_id,
        "tracking_url": tracking_url,
        "alert_message": alert_message,
        "nearest_police": nearest_police,
        "contacts": [_serialize_contact_short(c) for c in contacts],
        "is_test": payload.is_test,
        "created_at": now,
    }


@router.get("")
async def list_sos_history(
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> List[dict]:
    docs = (
        await db.sos_events.find({"user_id": current_user["user_id"]})
        .sort("created_at", -1)
        .to_list(length=50)
    )
    return [_serialize_event_summary(ev) for ev in docs]


@router.get("/{event_id}")
async def get_sos_detail(
    event_id: str,
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict:
    ev = await db.sos_events.find_one({"event_id": event_id, "user_id": current_user["user_id"]})
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SOS event not found")
    return _serialize_event_summary(ev)


@router.delete("/{event_id}")
async def delete_sos_event(
    event_id: str,
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict:
    ev = await db.sos_events.find_one({"event_id": event_id, "user_id": current_user["user_id"]})
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SOS event not found")
    for audio in ev.get("audio_files", []):
        path = audio.get("file_path")
        if path and os.path.exists(path):
            try:
                os.remove(path)
            except OSError:
                pass
    await db.sos_events.delete_one({"event_id": event_id, "user_id": current_user["user_id"]})
    return {"deleted": True}


@router.post("/{event_id}/location")
async def add_sos_location(
    event_id: str,
    payload: SOSLocationUpdate,
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict:
    ev = await db.sos_events.find_one({"event_id": event_id, "user_id": current_user["user_id"]})
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SOS event not found")
    if not ev.get("active", False):
        return {"updated": False, "active": False}

    ts = payload.recorded_at or datetime.now(timezone.utc)
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)
    point = {"lat": payload.lat, "lng": payload.lng, "ts": ts}
    if payload.accuracy is not None:
        point["accuracy"] = payload.accuracy

    update_fields: dict = {
        "last_location": point,
        "last_location_at": ts,
        "lost_signal": False,
    }
    if payload.battery_level is not None:
        update_fields["battery_level"] = payload.battery_level

    await db.sos_events.update_one(
        {"event_id": event_id},
        {"$set": update_fields, "$push": {"trail": {"$each": [point], "$slice": -500}}},
    )
    await db.users.update_one(
        {"user_id": current_user["user_id"]},
        {"$set": {"last_lat": payload.lat, "last_lng": payload.lng, "last_location_at": ts}},
    )
    return {"updated": True, "active": True, "trail_count": min(len(ev.get("trail", [])) + 1, 500)}


@router.post("/{event_id}/battery-alert")
async def send_battery_alert(
    event_id: str,
    payload: BatteryAlertRequest,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict:
    ev = await db.sos_events.find_one({"event_id": event_id, "user_id": current_user["user_id"]})
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SOS event not found")

    if ev.get("battery_alert_sent"):
        return {"sent": False, "reason": "already_sent"}

    settings = get_settings()
    now = datetime.now(timezone.utc)
    lat = payload.lat or (ev.get("last_location") or {}).get("lat")
    lng = payload.lng or (ev.get("last_location") or {}).get("lng")

    update_doc: dict = {"battery_alert_sent": True, "battery_level": payload.battery_level}
    if lat is not None and lng is not None:
        update_doc["last_location"] = {"lat": lat, "lng": lng, "ts": now}
        update_doc["last_location_at"] = now

    await db.sos_events.update_one({"event_id": event_id}, {"$set": update_doc})

    tracking_url = f"{settings.PUBLIC_BASE_URL.rstrip('/')}/track/{event_id}"
    contacts = await db.contacts.find({"user_id": current_user["user_id"]}).to_list(length=10)
    msg = build_battery_low_message(current_user, tracking_url, payload.battery_level)

    if ev.get("is_test"):
        phones = [current_user["phone"]] if current_user.get("phone") else []
    else:
        phones = [c["phone"] for c in contacts if c.get("phone")]

    background_tasks.add_task(send_bulk_sms, phones, msg)
    background_tasks.add_task(
        dispatch_sos_emails,
        current_user,
        contacts,
        lat,
        lng,
        tracking_url,
        ev.get("nearest_police"),
        bool(ev.get("is_test", False)),
        False,
        True,
        f"Phone battery below 10% ({payload.battery_level}%).",
    )
    return {"sent": True, "message": msg}


@router.post("/{event_id}/stop")
async def stop_sos(
    event_id: str,
    background_tasks: BackgroundTasks,
    payload: Optional[SOSStopRequest] = Body(default=None),
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict:
    ev = await db.sos_events.find_one({"event_id": event_id, "user_id": current_user["user_id"]})
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SOS event not found")

    req_body = payload or SOSStopRequest()
    now = datetime.now(timezone.utc)
    update_fields: dict = {"active": False, "stopped_at": now, "stop_reason": req_body.reason}
    if req_body.lat is not None and req_body.lng is not None:
        update_fields["last_location"] = {"lat": req_body.lat, "lng": req_body.lng, "ts": now}

    await db.sos_events.update_one({"event_id": event_id}, {"$set": update_fields})

    contacts = await db.contacts.find({"user_id": current_user["user_id"]}).to_list(length=10)
    is_test = bool(ev.get("is_test", False))
    safe_msg = build_safe_stopped_message(current_user, is_test=is_test)

    if is_test:
        phones = [current_user["phone"]] if current_user.get("phone") else []
    else:
        phones = [c["phone"] for c in contacts if c.get("phone")]

    background_tasks.add_task(send_bulk_sms, phones, safe_msg)
    background_tasks.add_task(dispatch_safe_emails, current_user, contacts, is_test)

    return {"stopped": True, "safe_message": safe_msg, "stopped_at": now}


@router.post("/{event_id}/audio")
async def upload_sos_audio(
    event_id: str,
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict:
    ev = await db.sos_events.find_one({"event_id": event_id, "user_id": current_user["user_id"]})
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SOS event not found")

    settings = get_settings()
    max_file_bytes = settings.MAX_AUDIO_FILE_MB * 1024 * 1024
    max_event_bytes = settings.MAX_EVENT_AUDIO_MB * 1024 * 1024

    content = await file.read(max_file_bytes + 1)
    if len(content) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty audio upload is not allowed.")
    if len(content) > max_file_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Audio chunk exceeds {settings.MAX_AUDIO_FILE_MB} MB limit.",
        )

    existing_total = sum(a.get("size_bytes", 0) for a in ev.get("audio_files", []))
    if existing_total + len(content) > max_event_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Total audio storage per SOS event exceeds {settings.MAX_EVENT_AUDIO_MB} MB limit.",
        )

    allowed_exts = {".m4a", ".mp4", ".aac", ".wav", ".mp3", ".3gp", ".ogg", ".webm"}
    os.makedirs(settings.UPLOADS_DIR, exist_ok=True)
    audio_id = f"aud_{secrets.token_urlsafe(10)}"
    ext = os.path.splitext(file.filename or "chunk.m4a")[1].lower() or ".m4a"
    safe_ext = ext if ext in allowed_exts else ".m4a"
    file_path = os.path.join(settings.UPLOADS_DIR, f"{event_id}_{audio_id}{safe_ext}")

    with open(file_path, "wb") as f:
        f.write(content)

    audio_meta = {
        "audio_id": audio_id,
        "filename": f"{audio_id}{safe_ext}",
        "file_path": file_path,
        "content_type": file.content_type or "audio/m4a",
        "size_bytes": len(content),
        "uploaded_at": datetime.now(timezone.utc),
    }
    await db.sos_events.update_one({"event_id": event_id}, {"$push": {"audio_files": audio_meta}})
    return {
        "audio_id": audio_id,
        "size_bytes": len(content),
        "uploaded_at": audio_meta["uploaded_at"],
    }


@router.get("/{event_id}/audio")
async def list_sos_audio(
    event_id: str,
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> List[dict]:
    ev = await db.sos_events.find_one({"event_id": event_id, "user_id": current_user["user_id"]})
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SOS event not found")
    return [
        {
            "audio_id": a["audio_id"],
            "filename": a["filename"],
            "size_bytes": a["size_bytes"],
            "uploaded_at": a["uploaded_at"],
        }
        for a in ev.get("audio_files", [])
    ]


@router.get("/{event_id}/audio/{audio_id}")
async def download_sos_audio(
    event_id: str,
    audio_id: str,
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> FileResponse:
    ev = await db.sos_events.find_one({"event_id": event_id, "user_id": current_user["user_id"]})
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="SOS event not found")
    match = next((a for a in ev.get("audio_files", []) if a["audio_id"] == audio_id), None)
    if not match or not os.path.exists(match["file_path"]):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Audio file not found")
    return FileResponse(
        match["file_path"],
        media_type=match.get("content_type", "audio/m4a"),
        filename=match["filename"],
    )
