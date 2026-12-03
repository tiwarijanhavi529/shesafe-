import asyncio
from datetime import datetime, timedelta, timezone
import logging
import os
import secrets
from typing import Any
from app.config import get_settings
from app.db import db_manager
from app.services.email_service import dispatch_sos_emails
from app.services.messages import build_sos_sms_message
from app.services.places import fetch_nearby_places
from app.services.sms import send_bulk_sms

logger = logging.getLogger("shesafe.background")


async def run_timer_escalation_once(db: Any) -> int:
    """Escalate timers expired for > 2 minutes without arrival."""
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(minutes=2)
    cursor = db.timers.find({"status": "active", "end_time": {"$lte": cutoff}})
    timers = await cursor.to_list(length=100)
    escalated_count = 0
    settings = get_settings()

    for timer in timers:
        user = await db.users.find_one({"user_id": timer["user_id"]})
        if not user:
            await db.timers.update_one({"timer_id": timer["timer_id"]}, {"$set": {"status": "escalated"}})
            continue

        contacts = await db.contacts.find({"user_id": user["user_id"]}).to_list(length=10)
        lat = timer.get("last_lat") or user.get("last_lat")
        lng = timer.get("last_lng") or user.get("last_lng")
        nearest_police = None
        if lat is not None and lng is not None:
            places = await fetch_nearby_places(lat, lng, category="police")
            if places:
                nearest_police = places[0]

        event_id = secrets.token_urlsafe(24)
        tracking_url = f"{settings.PUBLIC_BASE_URL.rstrip('/')}/track/{event_id}"
        trail = [{"lat": lat, "lng": lng, "ts": now}] if lat is not None and lng is not None else []

        event_doc = {
            "event_id": event_id,
            "user_id": user["user_id"],
            "is_test": False,
            "active": True,
            "lost_signal": False,
            "followup_email_sent": False,
            "source": "timer_escalation",
            "timer_id": timer["timer_id"],
            "profile_snapshot": {
                "name": user.get("name"),
                "phone": user.get("phone"),
                "father_name": user.get("father_name"),
                "mother_name": user.get("mother_name"),
                "permanent_address": user.get("permanent_address"),
                "blood_group": user.get("blood_group"),
                "medical_notes": user.get("medical_notes"),
                "language": user.get("language", "en"),
            },
            "last_location": {"lat": lat, "lng": lng, "ts": now} if lat is not None and lng is not None else None,
            "trail": trail,
            "nearest_police": nearest_police,
            "audio_files": [],
            "responses": [],
            "created_at": now,
            "last_location_at": now if lat is not None and lng is not None else None,
            "stopped_at": None,
        }
        await db.sos_events.insert_one(event_doc)
        await db.sos_events.update_many(
            {"timer_id": timer["timer_id"], "source": "safe_trip", "active": True},
            {"$set": {"active": False, "stopped_at": now}},
        )
        await db.timers.update_one(
            {"timer_id": timer["timer_id"]},
            {"$set": {"status": "escalated", "escalated_event_id": event_id, "escalated_at": now}},
        )

        sms_body = build_sos_sms_message(
            user=user,
            lat=lat,
            lng=lng,
            tracking_url=tracking_url,
            nearest_police=nearest_police,
            location_unavailable=(lat is None or lng is None),
            location_is_last_known=(lat is not None and lng is not None),
        )
        phones = [c["phone"] for c in contacts if c.get("phone")]
        sms_result = await send_bulk_sms(phones, sms_body)
        if sms_result.get("skipped", 0) > 0:
            logger.info("Safe Trip timer escalated; Twilio not configured so SMS logged only.")

        await dispatch_sos_emails(
            user=user,
            contacts=contacts,
            lat=lat,
            lng=lng,
            tracking_url=tracking_url,
            nearest_police=nearest_police,
            location_is_last_known=(lat is not None and lng is not None),
            custom_banner="Safe Trip timer expired without check-in.",
        )
        escalated_count += 1
    return escalated_count


async def run_signal_and_followup_once(db: Any) -> None:
    """Mark active SOS events as lost_signal after 3 min without update and send 5-min email followup."""
    now = datetime.now(timezone.utc)
    lost_cutoff = now - timedelta(minutes=3)
    followup_cutoff = now - timedelta(minutes=5)
    settings = get_settings()

    # 1. Lost signal check (only real SOS events, not Safe Trip companion links)
    await db.sos_events.update_many(
        {
            "active": True,
            "source": {"$ne": "safe_trip"},
            "lost_signal": {"$ne": True},
            "last_location_at": {"$ne": None, "$lte": lost_cutoff},
        },
        {"$set": {"lost_signal": True, "lost_signal_at": now}},
    )

    # 2. 5-minute followup email (only real active SOS events, not Safe Trip companion links)
    cursor = db.sos_events.find(
        {
            "active": True,
            "source": {"$ne": "safe_trip"},
            "is_test": {"$ne": True},
            "followup_email_sent": {"$ne": True},
            "created_at": {"$lte": followup_cutoff},
        }
    )
    events = await cursor.to_list(length=50)
    for ev in events:
        user = await db.users.find_one({"user_id": ev["user_id"]})
        if not user:
            continue
        contacts = await db.contacts.find({"user_id": user["user_id"]}).to_list(length=10)
        last_loc = ev.get("last_location") or {}
        tracking_url = f"{settings.PUBLIC_BASE_URL.rstrip('/')}/track/{ev['event_id']}"
        await dispatch_sos_emails(
            user=user,
            contacts=contacts,
            lat=last_loc.get("lat"),
            lng=last_loc.get("lng"),
            tracking_url=tracking_url,
            nearest_police=ev.get("nearest_police"),
            is_followup=True,
            location_is_last_known=bool(ev.get("lost_signal")),
        )
        await db.sos_events.update_one(
            {"event_id": ev["event_id"]},
            {"$set": {"followup_email_sent": True, "followup_email_at": now}},
        )


async def run_retention_cleanup_once(db: Any) -> int:
    """Remove audio files and location trails older than RETENTION_DAYS."""
    settings = get_settings()
    cutoff = datetime.now(timezone.utc) - timedelta(days=settings.RETENTION_DAYS)
    cursor = db.sos_events.find(
        {
            "created_at": {"$lte": cutoff},
            "$or": [{"trail.0": {"$exists": True}}, {"audio_files.0": {"$exists": True}}],
        }
    )
    events = await cursor.to_list(length=200)
    cleaned = 0
    for ev in events:
        for audio in ev.get("audio_files", []):
            path = audio.get("file_path")
            if path and os.path.exists(path):
                try:
                    os.remove(path)
                except OSError:
                    pass
        await db.sos_events.update_one(
            {"event_id": ev["event_id"]},
            {"$set": {"trail": [], "audio_files": [], "retention_cleaned_at": datetime.now(timezone.utc)}},
        )
        cleaned += 1
    return cleaned


async def background_worker_loop(stop_event: asyncio.Event) -> None:
    """Periodic worker loop that survives errors cleanly."""
    tick = 0
    while not stop_event.is_set():
        try:
            db = await db_manager.ensure_connected()
            await run_timer_escalation_once(db)
            await run_signal_and_followup_once(db)
            if tick % 60 == 0:
                await run_retention_cleanup_once(db)
            tick += 1
        except Exception as exc:
            logger.error(f"Background loop error (will continue): {type(exc).__name__}")
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=60.0)
        except asyncio.TimeoutError:
            pass
