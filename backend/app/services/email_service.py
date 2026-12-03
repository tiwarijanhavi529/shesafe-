import asyncio
from datetime import datetime, timezone
from email.message import EmailMessage
import html
import logging
from typing import Any, Dict, List, Optional, Tuple
import aiosmtplib
import httpx
from app.config import get_settings
from app.security import rate_limiter
from app.services.messages import build_maps_link, format_address_dict

logger = logging.getLogger("shesafe.email")


def is_email_configured() -> bool:
    settings = get_settings()
    has_smtp = bool(settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD)
    has_resend = bool(settings.RESEND_API_KEY and (settings.EMAIL_FROM_ADDRESS or settings.SMTP_USER))
    has_sendgrid = bool(settings.SENDGRID_API_KEY and (settings.EMAIL_FROM_ADDRESS or settings.SMTP_USER))
    return has_smtp or has_resend or has_sendgrid


async def _send_via_smtp(to_email: str, subject: str, text_body: str, html_body: str) -> None:
    settings = get_settings()
    from_addr = settings.EMAIL_FROM_ADDRESS or settings.SMTP_USER
    msg = EmailMessage()
    msg["From"] = f"{settings.EMAIL_FROM_NAME} <{from_addr}>"
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    use_tls = settings.SMTP_PORT == 465
    start_tls = not use_tls
    await aiosmtplib.send(
        msg,
        hostname=settings.SMTP_HOST,
        port=settings.SMTP_PORT,
        username=settings.SMTP_USER,
        password=settings.SMTP_PASSWORD,
        use_tls=use_tls,
        start_tls=start_tls,
        timeout=15,
    )


async def _send_via_resend(to_email: str, subject: str, text_body: str, html_body: str) -> None:
    settings = get_settings()
    from_addr = settings.EMAIL_FROM_ADDRESS or settings.SMTP_USER
    async with httpx.AsyncClient(timeout=12.0) as client:
        resp = await client.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {settings.RESEND_API_KEY}"},
            json={
                "from": f"{settings.EMAIL_FROM_NAME} <{from_addr}>",
                "to": [to_email],
                "subject": subject,
                "text": text_body,
                "html": html_body,
            },
        )
        resp.raise_for_status()


async def _send_via_sendgrid(to_email: str, subject: str, text_body: str, html_body: str) -> None:
    settings = get_settings()
    from_addr = settings.EMAIL_FROM_ADDRESS or settings.SMTP_USER
    async with httpx.AsyncClient(timeout=12.0) as client:
        resp = await client.post(
            "https://api.sendgrid.com/v3/mail/send",
            headers={"Authorization": f"Bearer {settings.SENDGRID_API_KEY}"},
            json={
                "personalizations": [{"to": [{"email": to_email}]}],
                "from": {"email": from_addr, "name": settings.EMAIL_FROM_NAME},
                "subject": subject,
                "content": [
                    {"type": "text/plain", "value": text_body},
                    {"type": "text/html", "value": html_body},
                ],
            },
        )
        resp.raise_for_status()


async def send_single_email_with_retry(
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str,
    user_id: str,
) -> bool:
    """Send an email with rate limiting and up to 3 retries. Never raises."""
    settings = get_settings()
    if not is_email_configured():
        logger.warning("Email settings are not configured; skipping email alert.")
        return False

    allowed, _ = rate_limiter.check(f"email:{user_id}", settings.EMAIL_RATE_LIMIT_PER_HOUR, 3600)
    if not allowed:
        logger.warning("Hourly email rate limit reached for user; skipping email.")
        return False

    for attempt in range(3):
        try:
            if settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD:
                await _send_via_smtp(to_email, subject, text_body, html_body)
            elif settings.RESEND_API_KEY:
                await _send_via_resend(to_email, subject, text_body, html_body)
            elif settings.SENDGRID_API_KEY:
                await _send_via_sendgrid(to_email, subject, text_body, html_body)
            return True
        except Exception as exc:
            logger.warning(f"Email send attempt {attempt + 1} failed: {type(exc).__name__}")
            if attempt < 2:
                await asyncio.sleep(0.5 * (2**attempt))

    logger.error("Email delivery failed after 3 retries.")
    return False


def build_sos_email_content(
    user: Dict[str, Any],
    lat: Optional[float],
    lng: Optional[float],
    tracking_url: str,
    nearest_police: Optional[Dict[str, Any]],
    is_test: bool = False,
    is_followup: bool = False,
    location_is_last_known: bool = False,
    custom_banner: Optional[str] = None,
) -> Tuple[str, str, str]:
    """Return (subject, plain_text, html_body) with all user fields HTML-escaped."""
    lang = user.get("language", "en")
    name = (user.get("name") or "").strip() or "User"
    phone = (user.get("phone") or "").strip()
    father = (user.get("father_name") or "").strip()
    mother = (user.get("mother_name") or "").strip()
    addr = format_address_dict(user.get("permanent_address"))
    maps_link = build_maps_link(lat, lng)
    alert_time = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    if is_test:
        subject = (
            f"TEST - अभ्यास अलर्ट: {name} को मदद चाहिए"
            if lang == "hi"
            else f"TEST - practice alert: {name} needs help"
        )
    elif is_followup:
        subject = (
            f"SOS जारी है (5 मिनट अपडेट): {name}"
            if lang == "hi"
            else f"SOS ACTIVE (5-min update): {name} still needs help"
        )
    else:
        subject = (
            f"आपातकाल: {name} को मदद चाहिए"
            if lang == "hi"
            else f"EMERGENCY: {name} needs help"
        )

    # Plain text
    text_lines = []
    if is_test:
        text_lines.append("TEST - this is a practice alert.")
    if custom_banner:
        text_lines.append(custom_banner)
    text_lines.append(f"{'आपातकाल' if lang == 'hi' else 'EMERGENCY'}: {name}")
    if phone:
        text_lines.append(f"{'फोन' if lang == 'hi' else 'Phone'}: {phone}")
    if father or mother:
        text_lines.append(f"{'माता-पिता' if lang == 'hi' else 'Parents'}: {' / '.join([p for p in [father, mother] if p])}")
    if addr:
        text_lines.append(f"{'स्थायी पता' if lang == 'hi' else 'Home address'}: {addr}")
    text_lines.append(f"{'समय' if lang == 'hi' else 'Time'}: {alert_time}")
    if maps_link:
        loc_lbl = "Last known location" if location_is_last_known else "Current location"
        text_lines.append(f"{loc_lbl}: {maps_link}")
    if tracking_url:
        text_lines.append(f"Live location: {tracking_url}")
    if nearest_police and nearest_police.get("name"):
        np_parts = [nearest_police["name"]]
        if nearest_police.get("distance_km") is not None:
            np_parts.append(f"{nearest_police['distance_km']} km")
        if nearest_police.get("phone"):
            np_parts.append(nearest_police["phone"])
        text_lines.append(f"Nearest police station: {', '.join(np_parts)}")
    text_lines.append(
        "कृपया तुरंत उन्हें या पुलिस (112) को कॉल करें।"
        if lang == "hi"
        else "Please call her or the police (112) immediately."
    )
    text_body = "\n".join(text_lines)

    # Escaped HTML
    e_name = html.escape(name)
    e_phone = html.escape(phone)
    e_parents = html.escape(" / ".join([p for p in [father, mother] if p]))
    e_addr = html.escape(addr)
    e_time = html.escape(alert_time)
    e_track = html.escape(tracking_url, quote=True)
    e_maps = html.escape(maps_link or "", quote=True)
    e_banner = html.escape(custom_banner or "")

    header_title = (
        "TEST - PRACTICE ALERT" if is_test else ("आपातकालीन SOS अलर्ट" if lang == "hi" else "EMERGENCY SOS ALERT")
    )
    rows_html = []
    if e_banner:
        rows_html.append(f"<p style='background:#fff3cd;color:#664d03;padding:10px;border-radius:8px;'><strong>{e_banner}</strong></p>")
    rows_html.append(f"<p style='font-size:18px;margin:8px 0;'><strong>{e_name}</strong></p>")
    if e_phone:
        rows_html.append(
            f"<p style='margin:6px 0;'><strong>{'फोन' if lang == 'hi' else 'Phone'}:</strong> "
            f"<a href='tel:{e_phone}' style='color:#3B2A7A;font-weight:bold;'>{e_phone}</a></p>"
        )
    if e_parents:
        rows_html.append(f"<p style='margin:6px 0;'><strong>{'माता-पिता' if lang == 'hi' else 'Parents'}:</strong> {e_parents}</p>")
    if e_addr:
        rows_html.append(f"<p style='margin:6px 0;'><strong>{'स्थायी पता' if lang == 'hi' else 'Home address'}:</strong> {e_addr}</p>")
    rows_html.append(f"<p style='margin:6px 0;'><strong>{'समय' if lang == 'hi' else 'Time'}:</strong> {e_time}</p>")

    buttons_html = []
    if e_maps:
        btn_lbl = "Google Maps में खोलें" if lang == "hi" else "Open in Google Maps"
        buttons_html.append(
            f"<a href='{e_maps}' style='display:inline-block;background:#3B2A7A;color:#ffffff;"
            f"padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold;margin:6px 8px 6px 0;'>{btn_lbl}</a>"
        )
    if e_track:
        btn_lbl = "लाइव लोकेशन देखें" if lang == "hi" else "Watch live location"
        buttons_html.append(
            f"<a href='{e_track}' style='display:inline-block;background:#D3202F;color:#ffffff;"
            f"padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold;margin:6px 0;'>{btn_lbl}</a>"
        )

    police_html = ""
    if nearest_police and nearest_police.get("name"):
        p_name = html.escape(str(nearest_police["name"]))
        p_dist = html.escape(str(nearest_police.get("distance_km", "")))
        p_phone = html.escape(str(nearest_police.get("phone") or ""))
        p_lat = nearest_police.get("lat")
        p_lng = nearest_police.get("lng")
        nav_link = f"https://www.google.com/maps/dir/?api=1&destination={p_lat},{p_lng}" if p_lat is not None and p_lng is not None else ""
        police_phone_part = f" — <a href='tel:{p_phone}'>{p_phone}</a>" if p_phone else ""
        nav_part = f" (<a href='{html.escape(nav_link, quote=True)}'>Navigate</a>)" if nav_link else ""
        dist_part = f" ({p_dist} km)" if p_dist else ""
        police_html = (
            f"<div style='background:#F6F3F8;padding:12px;border-radius:8px;margin-top:14px;'>"
            f"<strong>{'नजदीकी पुलिस स्टेशन' if lang == 'hi' else 'Nearest Police Station'}:</strong><br>"
            f"{p_name}{dist_part}{police_phone_part}{nav_part}"
            f"</div>"
        )

    footer_line = (
        "कृपया तुरंत उन्हें या पुलिस (112) को कॉल करें।"
        if lang == "hi"
        else "Please call her or the police (112) immediately."
    )

    html_body = f"""<!DOCTYPE html>
<html>
<body style="font-family:Arial,sans-serif;background:#F6F3F8;margin:0;padding:16px;color:#1F1A2E;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e5dff0;">
    <div style="background:#D3202F;color:#ffffff;padding:18px 20px;">
      <h1 style="margin:0;font-size:20px;">{header_title}</h1>
    </div>
    <div style="padding:20px;line-height:1.5;">
      {"".join(rows_html)}
      <div style="margin:16px 0;">{"".join(buttons_html)}</div>
      {police_html}
      <p style="margin-top:18px;font-weight:bold;color:#D3202F;">{footer_line}</p>
    </div>
  </div>
</body>
</html>"""

    return subject, text_body, html_body


def build_safe_email_content(user: Dict[str, Any], is_test: bool = False) -> Tuple[str, str, str]:
    lang = user.get("language", "en")
    name = (user.get("name") or "").strip() or "User"
    e_name = html.escape(name)
    prefix = "TEST - " if is_test else ""
    if lang == "hi":
        subject = f"{prefix}{name} अब सुरक्षित हैं"
        text_body = f"{prefix}{name} अब सुरक्षित हैं। लाइव ट्रैकिंग बंद कर दी गई है।"
    else:
        subject = f"{prefix}{name} is now safe"
        text_body = f"{prefix}{name} is now safe. Live tracking has ended."
    html_body = f"""<!DOCTYPE html>
<html><body style="font-family:Arial,sans-serif;background:#F6F3F8;padding:16px;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;">
    <div style="background:#1E7E34;color:#ffffff;padding:16px 20px;"><h2 style="margin:0;">{html.escape(subject)}</h2></div>
    <div style="padding:20px;"><p style="font-size:16px;">{html.escape(text_body)}</p>
    <p style="color:#555;font-size:13px;">SheSafe Safety Alert ({e_name})</p></div>
  </div>
</body></html>"""
    return subject, text_body, html_body


async def dispatch_sos_emails(
    user: Dict[str, Any],
    contacts: List[Dict[str, Any]],
    lat: Optional[float],
    lng: Optional[float],
    tracking_url: str,
    nearest_police: Optional[Dict[str, Any]],
    is_test: bool = False,
    is_followup: bool = False,
    location_is_last_known: bool = False,
    custom_banner: Optional[str] = None,
) -> Dict[str, int]:
    """Send SOS emails to contacts (or only user in test mode) plus copy to user."""
    recipients: List[str] = []
    user_email = user.get("email")
    if is_test:
        if user_email:
            recipients.append(user_email)
    else:
        for c in contacts:
            if c.get("email"):
                recipients.append(c["email"])
        if user_email:
            recipients.append(user_email)

    unique_recipients = list(dict.fromkeys([r.strip() for r in recipients if r and r.strip()]))
    if not unique_recipients:
        return {"sent": 0, "failed": 0, "skipped": 0}

    subject, text_body, html_body = build_sos_email_content(
        user=user,
        lat=lat,
        lng=lng,
        tracking_url=tracking_url,
        nearest_police=nearest_police,
        is_test=is_test,
        is_followup=is_followup,
        location_is_last_known=location_is_last_known,
        custom_banner=custom_banner,
    )

    sent = 0
    failed = 0
    for addr in unique_recipients:
        ok = await send_single_email_with_retry(addr, subject, text_body, html_body, user["user_id"])
        if ok:
            sent += 1
        else:
            failed += 1
    return {"sent": sent, "failed": failed, "skipped": 0}


async def dispatch_safe_emails(
    user: Dict[str, Any],
    contacts: List[Dict[str, Any]],
    is_test: bool = False,
) -> Dict[str, int]:
    recipients: List[str] = []
    user_email = user.get("email")
    if is_test:
        if user_email:
            recipients.append(user_email)
    else:
        for c in contacts:
            if c.get("email"):
                recipients.append(c["email"])
        if user_email:
            recipients.append(user_email)

    unique_recipients = list(dict.fromkeys([r.strip() for r in recipients if r and r.strip()]))
    if not unique_recipients:
        return {"sent": 0, "failed": 0}

    subject, text_body, html_body = build_safe_email_content(user, is_test=is_test)
    sent = 0
    failed = 0
    for addr in unique_recipients:
        ok = await send_single_email_with_retry(addr, subject, text_body, html_body, user["user_id"])
        if ok:
            sent += 1
        else:
            failed += 1
    return {"sent": sent, "failed": failed}
