from typing import Any
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import HTMLResponse
from app.config import get_settings
from app.db import db_manager

router = APIRouter(tags=["system"])


@router.get("/health")
async def health_check() -> dict:
    return {"status": "ok", "service": "shesafe-backend"}


@router.get("/ready")
async def readiness_check() -> dict:
    try:
        ok = await db_manager.ping()
        if not ok:
            raise RuntimeError("Database not initialized")
        return {"status": "ready", "database": "connected"}
    except Exception:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Database unavailable")


@router.get("/privacy", response_class=HTMLResponse)
async def privacy_policy() -> HTMLResponse:
    days = get_settings().RETENTION_DAYS
    return HTMLResponse(
        content=f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>SheSafe Privacy Policy / गोपनीयता नीति</title>
  <style>
    body {{ font-family: Arial, sans-serif; background:#F6F3F8; color:#1F1A2E; margin:0; padding:18px; line-height:1.6; }}
    .wrap {{ max-width:760px; margin:0 auto; background:#fff; padding:24px; border-radius:14px; }}
    h1, h2 {{ color:#3B2A7A; }}
    .box {{ background:#F6F3F8; padding:14px; border-radius:10px; margin:12px 0; }}
  </style>
</head>
<body>
  <div class="wrap">
    <h1>SheSafe Privacy Policy (English &amp; हिंदी)</h1>
    <p><strong>Disclaimer:</strong> SheSafe helps alert your emergency contacts quickly. It does not replace calling <strong>112</strong> or local emergency services.</p>

    <h2>1. Data We Collect / हम क्या डेटा एकत्र करते हैं</h2>
    <ul>
      <li><strong>Profile:</strong> Full name, phone number, parents' names, permanent address, optional email, blood group, and medical notes.</li>
      <li><strong>Emergency Contacts:</strong> Contact names, phone numbers, optional email addresses, and relations (up to 5).</li>
      <li><strong>During Active SOS / Safe Trip Only:</strong> Live GPS coordinates, location trail, battery level alerts (&lt;10%), and optional 30-second audio chunks recorded during SOS.</li>
    </ul>

    <h2>2. Who Sees Your Data / आपका डेटा कौन देखता है</h2>
    <p>Your profile details, permanent address, and live location are shared <strong>only</strong> with the emergency contacts you saved (via SMS, email, and the private random tracking link) when you trigger an SOS or Safe Trip alert.</p>

    <h2>3. Data Retention &amp; Deletion / डेटा संरक्षण और हटाना</h2>
    <p>Location trails and SOS audio files are automatically deleted after <strong>{days} days</strong>. Public tracking links stop showing live data a few hours after an SOS ends. You can delete individual SOS history items or tap <strong>"Delete my data"</strong> in Settings at any time to permanently erase your profile, contacts, events, timers, and audio files.</p>

    <hr />
    <div class="box">
      <h2>गोपनीयता नीति (हिंदी में)</h2>
      <p><strong>सूचना:</strong> SheSafe आपके परिवार और भरोसेमंद संपर्कों को तुरंत अलर्ट भेजने में मदद करता है, लेकिन यह 112 या पुलिस को कॉल करने का विकल्प नहीं है।</p>
      <p><strong>एकत्र किया गया डेटा:</strong> आपका नाम, फोन नंबर, माता-पिता का नाम, स्थायी पता, वैकल्पिक ईमेल, रक्त समूह, आपातकालीन संपर्क, और केवल SOS के समय आपकी लाइव लोकेशन व 30-सेकंड के ऑडियो क्लिप।</p>
      <p><strong>कौन देख सकता है:</strong> यह जानकारी केवल आपके द्वारा चुने गए आपातकालीन संपर्कों को SMS, ईमेल और ट्रैकिंग लिंक द्वारा भेजी जाती है।</p>
      <p><strong>डेटा हटाना:</strong> लोकेशन ट्रेल और ऑडियो {days} दिनों में अपने आप मिट जाते हैं। आप Settings में "मेरा डेटा हटाएं" दबाकर अपना पूरा डेटा तुरंत और हमेशा के लिए हटा सकती हैं।</p>
    </div>
  </div>
</body>
</html>"""
    )


@router.get("/terms", response_class=HTMLResponse)
async def terms_of_service() -> HTMLResponse:
    return HTMLResponse(
        content="""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>SheSafe Terms of Service / सेवा की शर्तें</title>
  <style>
    body {{ font-family: Arial, sans-serif; background:#F6F3F8; color:#1F1A2E; margin:0; padding:18px; line-height:1.6; }}
    .wrap {{ max-width:760px; margin:0 auto; background:#fff; padding:24px; border-radius:14px; }}
    h1, h2 {{ color:#3B2A7A; }}
  </style>
</head>
<body>
  <div class="wrap">
    <h1>SheSafe Terms of Service / सेवा की शर्तें</h1>
    <h2>Emergency Disclaimer</h2>
    <p>SheSafe is a personal safety companion designed to notify your chosen contacts during emergencies. Delivery of SMS, email, and live location depends on mobile network availability, device battery, GPS signal, and third-party providers. <strong>Always call 112 (or local emergency authorities) directly whenever possible.</strong></p>
    <h2>Responsible Use</h2>
    <p>Use the "Test SOS" feature in Settings for practice drills. Do not misuse emergency alerts or automated messaging.</p>
    <h2>हिंदी में शर्तें</h2>
    <p>SheSafe केवल आपके चुने हुए संपर्कों तक अलर्ट पहुंचाने का माध्यम है। नेटवर्क, बैटरी या GPS न होने पर संदेश में देरी हो सकती है। किसी भी वास्तविक खतरे में तुरंत <strong>112</strong> पर कॉल करें। अभ्यास के लिए Settings में "Test SOS" का उपयोग करें।</p>
  </div>
</body>
</html>"""
    )
