from datetime import datetime, timedelta, timezone
import secrets
from typing import Any, List
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from app.config import get_settings
from app.db import get_db
from app.models import TimerCreateRequest, TimerExtendRequest
from app.security import get_current_user
from app.services.messages import build_trip_arrived_message, build_trip_start_message
from app.services.sms import send_bulk_sms

router = APIRouter(prefix="/timers", tags=["timers"])


def _serialize_timer(doc: dict) -> dict:
    return {
        "timer_id": doc["timer_id"],
        "duration_minutes": doc["duration_minutes"],
        "note": doc.get("note", ""),
        "notify_contacts": bool(doc.get("notify_contacts", False)),
        "status": doc["status"],
        "start_time": doc["start_time"],
        "end_time": doc["end_time"],
        "tracking_url": doc.get("tracking_url"),
        "escalated_event_id": doc.get("escalated_event_id"),
    }


@router.get("")
async def list_timers(
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> List[dict]:
    docs = (
        await db.timers.find({"user_id": current_user["user_id"]})
        .sort("created_at", -1)
        .to_list(length=50)
    )
    return [_serialize_timer(t) for t in docs]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_timer(
    payload: TimerCreateRequest,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict:
    user_id = current_user["user_id"]
    settings = get_settings()
    now = datetime.now(timezone.utc)
    end_time = now + timedelta(minutes=payload.duration_minutes)
    timer_id = f"tmr_{secrets.token_urlsafe(12)}"

    # Mark any previous active timer as arrived so only one active trip exists at a time
    await db.timers.update_many(
        {"user_id": user_id, "status": "active"},
        {"$set": {"status": "arrived", "arrived_at": now}},
    )

    # Create a companion tracking link if user chooses to notify contacts
    tracking_url = None
    if payload.notify_contacts:
        event_id = secrets.token_urlsafe(24)
        tracking_url = f"{settings.PUBLIC_BASE_URL.rstrip('/')}/track/{event_id}"
        loc_entry = (
            {"lat": payload.lat, "lng": payload.lng, "ts": now}
            if payload.lat is not None and payload.lng is not None
            else None
        )
        await db.sos_events.insert_one(
            {
                "event_id": event_id,
                "user_id": user_id,
                "is_test": False,
                "active": True,
                "lost_signal": False,
                "source": "safe_trip",
                "timer_id": timer_id,
                "profile_snapshot": {
                    "name": current_user.get("name"),
                    "phone": current_user.get("phone"),
                    "language": current_user.get("language", "en"),
                },
                "last_location": loc_entry,
                "trail": [loc_entry] if loc_entry else [],
                "nearest_police": None,
                "audio_files": [],
                "responses": [],
                "created_at": now,
                "last_location_at": now if loc_entry else None,
                "stopped_at": None,
            }
        )
        contacts = await db.contacts.find({"user_id": user_id}).to_list(length=10)
        phones = [c["phone"] for c in contacts if c.get("phone")]
        msg = build_trip_start_message(current_user, payload.duration_minutes, payload.note.strip(), tracking_url)
        background_tasks.add_task(send_bulk_sms, phones, msg)

    if payload.lat is not None and payload.lng is not None:
        await db.users.update_one(
            {"user_id": user_id},
            {"$set": {"last_lat": payload.lat, "last_lng": payload.lng, "last_location_at": now}},
        )

    doc = {
        "timer_id": timer_id,
        "user_id": user_id,
        "duration_minutes": payload.duration_minutes,
        "note": payload.note.strip(),
        "notify_contacts": payload.notify_contacts,
        "status": "active",
        "start_time": now,
        "end_time": end_time,
        "last_lat": payload.lat,
        "last_lng": payload.lng,
        "tracking_url": tracking_url,
        "created_at": now,
    }
    await db.timers.insert_one(doc)
    return _serialize_timer(doc)


@router.post("/{timer_id}/extend")
async def extend_timer(
    timer_id: str,
    payload: TimerExtendRequest,
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict:
    doc = await db.timers.find_one({"timer_id": timer_id, "user_id": current_user["user_id"]})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Timer not found")
    if doc["status"] != "active":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Timer is no longer active")

    current_end = doc["end_time"]
    if current_end.tzinfo is None:
        current_end = current_end.replace(tzinfo=timezone.utc)
    base = max(current_end, datetime.now(timezone.utc))
    new_end = base + timedelta(minutes=payload.extra_minutes)
    new_duration = doc["duration_minutes"] + payload.extra_minutes

    await db.timers.update_one(
        {"timer_id": timer_id},
        {"$set": {"end_time": new_end, "duration_minutes": new_duration}},
    )
    doc["end_time"] = new_end
    doc["duration_minutes"] = new_duration
    return _serialize_timer(doc)


@router.post("/{timer_id}/arrived")
async def mark_timer_arrived(
    timer_id: str,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict:
    doc = await db.timers.find_one({"timer_id": timer_id, "user_id": current_user["user_id"]})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Timer not found")

    now = datetime.now(timezone.utc)
    await db.timers.update_one(
        {"timer_id": timer_id},
        {"$set": {"status": "arrived", "arrived_at": now}},
    )
    # Stop companion tracking event if created
    await db.sos_events.update_many(
        {"timer_id": timer_id, "source": "safe_trip", "active": True},
        {"$set": {"active": False, "stopped_at": now}},
    )

    if doc.get("notify_contacts"):
        contacts = await db.contacts.find({"user_id": current_user["user_id"]}).to_list(length=10)
        phones = [c["phone"] for c in contacts if c.get("phone")]
        msg = build_trip_arrived_message(current_user)
        background_tasks.add_task(send_bulk_sms, phones, msg)

    doc["status"] = "arrived"
    return _serialize_timer(doc)
