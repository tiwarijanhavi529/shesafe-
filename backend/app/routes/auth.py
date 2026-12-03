from datetime import datetime, timedelta, timezone
import secrets
from typing import Any
from fastapi import APIRouter, Depends, HTTPException, Request, status
from app.config import get_settings
from app.db import get_db
from app.models import OTPRequest, OTPVerifyRequest, UserRegisterRequest
from app.security import create_device_token, enforce_rate_limit, get_client_ip, get_current_user
from app.services.sms import send_otp_sms, verify_otp_via_twilio

router = APIRouter(tags=["auth"])


def _serialize_user(user: dict) -> dict:
    return {
        "user_id": user["user_id"],
        "name": user["name"],
        "phone": user["phone"],
        "father_name": user.get("father_name", ""),
        "mother_name": user.get("mother_name", ""),
        "permanent_address": user.get("permanent_address", {}),
        "email": user.get("email"),
        "blood_group": user.get("blood_group", ""),
        "medical_notes": user.get("medical_notes", ""),
        "language": user.get("language", "en"),
        "phone_verified": user.get("phone_verified", False),
        "created_at": user["created_at"],
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register_user(
    payload: UserRegisterRequest,
    request: Request,
    db: Any = Depends(get_db),
) -> dict:
    """Create a one-time user profile and return a 1-year device JWT."""
    enforce_rate_limit("register", get_client_ip(request), max_requests=10, window_seconds=3600)

    existing = await db.users.find_one({"phone": payload.phone})
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this phone number already exists. Use 'Restore my profile' with OTP.",
        )

    now = datetime.now(timezone.utc)
    user_id = f"usr_{secrets.token_urlsafe(12)}"
    token_version = 1
    doc = {
        "user_id": user_id,
        "name": payload.name,
        "phone": payload.phone,
        "father_name": payload.father_name,
        "mother_name": payload.mother_name,
        "permanent_address": payload.permanent_address.model_dump(),
        "email": str(payload.email) if payload.email else None,
        "blood_group": payload.blood_group,
        "medical_notes": payload.medical_notes,
        "language": payload.language,
        "phone_verified": payload.phone_verified,
        "token_version": token_version,
        "created_at": now,
        "updated_at": now,
    }
    await db.users.insert_one(doc)
    token = create_device_token(user_id, token_version)
    return {"token": token, "user": _serialize_user(doc)}


@router.post("/auth/request-otp")
async def request_otp(
    payload: OTPRequest,
    request: Request,
    db: Any = Depends(get_db),
) -> dict:
    """Send a 6-digit OTP to restore an existing profile (or verify phone during setup)."""
    ip = get_client_ip(request)
    enforce_rate_limit("otp_ip", ip, max_requests=15, window_seconds=900)
    enforce_rate_limit("otp_phone", payload.phone, max_requests=5, window_seconds=900)

    user = await db.users.find_one({"phone": payload.phone})
    # Generate 6-digit code
    code = f"{secrets.randbelow(900000) + 100000}"
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(minutes=5)

    await db.otps.delete_many({"phone": payload.phone})
    await db.otps.insert_one(
        {
            "phone": payload.phone,
            "code": code,
            "attempts": 0,
            "created_at": now,
            "expires_at": expires_at,
        }
    )

    if user or get_settings().DEV_OTP:
        await send_otp_sms(payload.phone, code)

    # Do not leak whether account exists on request, unless DEV_OTP is explicitly active for developer testing
    resp = {"sent": True, "expires_in_seconds": 300}
    if get_settings().DEV_OTP and get_settings().ENVIRONMENT == "development":
        resp["dev_note"] = "DEV_OTP=true: check server console for the 6-digit code."
    return resp


@router.post("/auth/verify-otp")
async def verify_otp(
    payload: OTPVerifyRequest,
    request: Request,
    db: Any = Depends(get_db),
) -> dict:
    """Verify OTP (max 5 attempts, 5 min expiry), rotate device token, and return profile + contacts."""
    enforce_rate_limit("otp_verify", get_client_ip(request), max_requests=20, window_seconds=900)
    enforce_rate_limit("otp_verify_phone", payload.phone, max_requests=10, window_seconds=900)

    otp_doc = await db.otps.find_one({"phone": payload.phone})
    if not otp_doc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="OTP expired or not requested")

    now = datetime.now(timezone.utc)
    expires_at = otp_doc["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if now > expires_at:
        await db.otps.delete_one({"_id": otp_doc["_id"]})
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="OTP expired")

    if otp_doc.get("attempts", 0) >= 5:
        await db.otps.delete_one({"_id": otp_doc["_id"]})
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Maximum OTP attempts exceeded")

    settings = get_settings()
    if settings.TWILIO_SID and settings.TWILIO_TOKEN and settings.TWILIO_VERIFY_SID:
        code_ok = await verify_otp_via_twilio(payload.phone, payload.code)
    else:
        code_ok = otp_doc["code"] == payload.code

    if not code_ok:
        await db.otps.update_one({"_id": otp_doc["_id"]}, {"$inc": {"attempts": 1}})
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid OTP code")

    await db.otps.delete_one({"_id": otp_doc["_id"]})

    user = await db.users.find_one({"phone": payload.phone})
    if not user:
        # Optional phone verification during pre-registration setup
        return {"verified": True, "account_exists": False}

    new_version = int(user.get("token_version", 1)) + 1
    await db.users.update_one(
        {"user_id": user["user_id"]},
        {"$set": {"token_version": new_version, "phone_verified": True, "updated_at": now}},
    )
    user["token_version"] = new_version
    user["phone_verified"] = True

    contacts = await db.contacts.find({"user_id": user["user_id"]}).to_list(length=10)
    serialized_contacts = [
        {
            "contact_id": c["contact_id"],
            "name": c["name"],
            "phone": c.get("phone"),
            "email": c.get("email"),
            "relation": c.get("relation", ""),
            "is_primary": c.get("is_primary", False),
        }
        for c in contacts
    ]
    token = create_device_token(user["user_id"], new_version)
    return {
        "verified": True,
        "account_exists": True,
        "token": token,
        "user": _serialize_user(user),
        "contacts": serialized_contacts,
    }


@router.post("/auth/logout-other-devices")
async def logout_other_devices(
    current_user: dict = Depends(get_current_user),
    db: Any = Depends(get_db),
) -> dict:
    """Invalidate all previously issued device tokens and return a fresh token for this device."""
    new_version = int(current_user.get("token_version", 1)) + 1
    now = datetime.now(timezone.utc)
    await db.users.update_one(
        {"user_id": current_user["user_id"]},
        {"$set": {"token_version": new_version, "updated_at": now}},
    )
    fresh_token = create_device_token(current_user["user_id"], new_version)
    return {"token": fresh_token, "message": "All other devices have been logged out."}
