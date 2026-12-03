import logging
from typing import Dict, List
import httpx
from app.config import get_settings

logger = logging.getLogger("shesafe.sms")


def is_twilio_configured() -> bool:
    settings = get_settings()
    return bool(settings.TWILIO_SID and settings.TWILIO_TOKEN and settings.TWILIO_FROM)


async def send_sms_via_twilio(to_phone: str, body: str) -> bool:
    """Send an SMS via Twilio REST API. Returns True if sent, False if skipped or failed."""
    settings = get_settings()
    if not is_twilio_configured():
        return False

    url = f"https://api.twilio.com/2010-04-01/Accounts/{settings.TWILIO_SID}/Messages.json"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                url,
                auth=(settings.TWILIO_SID, settings.TWILIO_TOKEN),
                data={
                    "From": settings.TWILIO_FROM,
                    "To": to_phone,
                    "Body": body,
                },
            )
            if resp.status_code in (200, 201):
                return True
            logger.warning(f"Twilio SMS returned status {resp.status_code}")
            return False
    except Exception as exc:
        logger.warning(f"Twilio SMS send error: {type(exc).__name__}")
        return False


async def send_bulk_sms(phones: List[str], body: str) -> Dict[str, int]:
    """Send SMS to multiple unique phone numbers. Skips silently if Twilio is not configured."""
    if not is_twilio_configured():
        logger.info("Twilio not configured; skipping server-side SMS dispatch.")
        return {"sent": 0, "failed": 0, "skipped": len(phones)}

    sent = 0
    failed = 0
    unique_phones = list(dict.fromkeys([p for p in phones if p]))
    for phone in unique_phones:
        ok = await send_sms_via_twilio(phone, body)
        if ok:
            sent += 1
        else:
            failed += 1
    return {"sent": sent, "failed": failed, "skipped": 0}


async def send_otp_sms(to_phone: str, code: str) -> bool:
    """Send 6-digit OTP via Twilio Verify or Twilio SMS; logs only in DEV_OTP mode."""
    settings = get_settings()
    if settings.TWILIO_SID and settings.TWILIO_TOKEN and settings.TWILIO_VERIFY_SID:
        url = f"https://verify.twilio.com/v2/Services/{settings.TWILIO_VERIFY_SID}/Verifications"
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(
                    url,
                    auth=(settings.TWILIO_SID, settings.TWILIO_TOKEN),
                    data={"To": to_phone, "Channel": "sms"},
                )
                if resp.status_code in (200, 201):
                    return True
        except Exception as exc:
            logger.warning(f"Twilio Verify send error: {type(exc).__name__}")

    if is_twilio_configured():
        return await send_sms_via_twilio(
            to_phone,
            f"Your SheSafe verification code is {code}. Valid for 5 minutes. Do not share it.",
        )

    if settings.DEV_OTP:
        # Print directly to stdout only in explicit DEV_OTP mode so automated PII scrubber doesn't mask it
        print(f"[DEV_OTP] Verification code generated for account recovery: {code}", flush=True)
        return True

    logger.warning("Twilio is not configured and DEV_OTP=false; cannot deliver OTP.")
    return False


async def verify_otp_via_twilio(to_phone: str, code: str) -> bool:
    """Verify OTP using Twilio Verify service when TWILIO_VERIFY_SID is configured."""
    settings = get_settings()
    if not (settings.TWILIO_SID and settings.TWILIO_TOKEN and settings.TWILIO_VERIFY_SID):
        return False
    url = f"https://verify.twilio.com/v2/Services/{settings.TWILIO_VERIFY_SID}/VerificationCheck"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                url,
                auth=(settings.TWILIO_SID, settings.TWILIO_TOKEN),
                data={"To": to_phone, "Code": code},
            )
            if resp.status_code == 200:
                return resp.json().get("status") == "approved"
    except Exception as exc:
        logger.warning(f"Twilio Verify check error: {type(exc).__name__}")
    return False
