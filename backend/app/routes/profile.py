from datetime import datetime, timezone
import os
from typing import Any
from fastapi import APIRouter, Depends, HTTPException, status
from app.db import get_db
from app.models import UserUpdateRequest
from app.routes.auth import _serialize_user
from app.security import get_current_user
from app.services.email_service import build_sos_email_content, is_email_configured, send_single_email_with_retry

router = APIRouter(tags=["profile"])


@router.get("/me")
async def get_my_profile(current_user: dict = Depends(get_current_user)) -> dict:
    return _serialize_user(current_user)


@router.put("/me")
async def update_my_profile(
    payload: UserUpdateRequest,
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict:
    updates = {}
    if payload.name is not None:
        updates["name"] = payload.name.strip()
    if payload.phone is not None and payload.phone != current_user.get("phone"):
        existing = await db.users.find_one({"phone": payload.phone, "user_id": {"$ne": current_user["user_id"]}})
        if existing:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Phone number already in use")
        updates["phone"] = payload.phone
    if payload.father_name is not None:
        updates["father_name"] = payload.father_name.strip()
    if payload.mother_name is not None:
        updates["mother_name"] = payload.mother_name.strip()
    if payload.permanent_address is not None:
        updates["permanent_address"] = payload.permanent_address.model_dump()
    if "email" in payload.model_fields_set:
        updates["email"] = str(payload.email) if payload.email else None
    if payload.blood_group is not None:
        updates["blood_group"] = payload.blood_group.strip()
    if payload.medical_notes is not None:
        updates["medical_notes"] = payload.medical_notes.strip()
    if payload.language is not None:
        updates["language"] = payload.language

    if updates:
        updates["updated_at"] = datetime.now(timezone.utc)
        await db.users.update_one({"user_id": current_user["user_id"]}, {"$set": updates})
        current_user.update(updates)

    return _serialize_user(current_user)


@router.post("/me/test-email")
async def send_test_email(current_user: dict = Depends(get_current_user)) -> dict:
    """Send a sample practice SOS email to the user's own email address."""
    user_email = current_user.get("email")
    if not user_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please add your email address in My Profile first.",
        )
    if not is_email_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email service is not configured on the server yet.",
        )

    subject, text_body, html_body = build_sos_email_content(
        user=current_user,
        lat=current_user.get("last_lat") or 28.6139,
        lng=current_user.get("last_lng") or 77.2090,
        tracking_url="https://example.com/track/sample-test",
        nearest_police={"name": "Sample Police Station", "distance_km": 1.2, "phone": "112"},
        is_test=True,
        custom_banner="This is a test email from SheSafe Settings.",
    )
    ok = await send_single_email_with_retry(
        to_email=user_email,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
        user_id=current_user["user_id"],
    )
    if not ok:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Failed to send test email.")
    return {"sent": True, "to": user_email}


@router.delete("/me")
async def delete_my_account(
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict:
    """Permanently delete user, contacts, SOS events, timers, and all stored audio files."""
    user_id = current_user["user_id"]
    events = await db.sos_events.find({"user_id": user_id}).to_list(length=500)
    for ev in events:
        for audio in ev.get("audio_files", []):
            path = audio.get("file_path")
            if path and os.path.exists(path):
                try:
                    os.remove(path)
                except OSError:
                    pass

    await db.contacts.delete_many({"user_id": user_id})
    await db.sos_events.delete_many({"user_id": user_id})
    await db.timers.delete_many({"user_id": user_id})
    if current_user.get("phone"):
        await db.otps.delete_many({"phone": current_user["phone"]})
    await db.users.delete_one({"user_id": user_id})
    return {"deleted": True}
