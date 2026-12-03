from datetime import datetime, timedelta, timezone
import html
import secrets
from typing import Any
from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import HTMLResponse
from app.config import get_settings
from app.db import get_db
from app.models import TrackResponseRequest
from app.security import enforce_rate_limit, get_client_ip

router = APIRouter(prefix="/track", tags=["tracking"])


def _is_expired(ev: dict) -> bool:
    if ev.get("active", False):
        return False
    stopped_at = ev.get("stopped_at")
    if not stopped_at:
        return False
    if stopped_at.tzinfo is None:
        stopped_at = stopped_at.replace(tzinfo=timezone.utc)
    expiry = stopped_at + timedelta(hours=get_settings().TRACKING_EXPIRY_HOURS)
    return datetime.now(timezone.utc) > expiry


def _build_track_payload(ev: dict) -> dict:
    expired = _is_expired(ev)
    snap = ev.get("profile_snapshot") or {}
    if expired:
        return {
            "event_id": ev["event_id"],
            "expired": True,
            "active": False,
            "name": snap.get("name", "User"),
            "status": "expired",
            "message": "This live tracking link has expired after the emergency ended.",
        }

    last_loc = ev.get("last_location")
    return {
        "event_id": ev["event_id"],
        "expired": False,
        "active": bool(ev.get("active", False)),
        "is_test": bool(ev.get("is_test", False)),
        "lost_signal": bool(ev.get("lost_signal", False)),
        "name": snap.get("name", "User"),
        "user_phone": snap.get("phone"),
        "last_location": last_loc,
        "last_location_at": ev.get("last_location_at"),
        "trail_count": len(ev.get("trail", [])),
        "nearest_police": ev.get("nearest_police"),
        "responses": ev.get("responses", []),
        "created_at": ev.get("created_at"),
        "stopped_at": ev.get("stopped_at"),
    }


@router.get("/{event_id}/data")
async def get_tracking_data(
    event_id: str,
    request: Request,
    db: Any = Depends(get_db),
) -> dict:
    enforce_rate_limit("track_data", get_client_ip(request), max_requests=120, window_seconds=60)
    ev = await db.sos_events.find_one({"event_id": event_id})
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tracking session not found")
    return _build_track_payload(ev)


@router.post("/{event_id}/response", status_code=status.HTTP_201_CREATED)
async def post_tracking_response(
    event_id: str,
    payload: TrackResponseRequest,
    request: Request,
    db: Any = Depends(get_db),
) -> dict:
    enforce_rate_limit("track_resp", get_client_ip(request), max_requests=30, window_seconds=300)
    ev = await db.sos_events.find_one({"event_id": event_id})
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Tracking session not found")
    if _is_expired(ev):
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="Tracking link has expired")

    resp_doc = {
        "response_id": f"rsp_{secrets.token_urlsafe(8)}",
        "responder_name": payload.responder_name,
        "status": payload.status,
        "created_at": datetime.now(timezone.utc),
    }
    await db.sos_events.update_one(
        {"event_id": event_id},
        {"$push": {"responses": {"$each": [resp_doc], "$slice": -50}}},
    )
    return {"saved": True, "response": resp_doc}


@router.get("/{event_id}", response_class=HTMLResponse)
async def get_tracking_page(
    event_id: str,
    request: Request,
    db: Any = Depends(get_db),
) -> HTMLResponse:
    enforce_rate_limit("track_page", get_client_ip(request), max_requests=120, window_seconds=300)
    ev = await db.sos_events.find_one({"event_id": event_id})
    if not ev:
        return HTMLResponse(
            content="""<!DOCTYPE html><html><head><meta name="robots" content="noindex,nofollow">
            <meta name="viewport" content="width=device-width,initial-scale=1"><title>SheSafe - Not Found</title></head>
            <body style="font-family:Arial,sans-serif;background:#F6F3F8;padding:32px;text-align:center;">
            <h2>Tracking Link Not Found</h2><p>This link is invalid or has been removed.</p></body></html>""",
            status_code=404,
        )

    data = _build_track_payload(ev)
    safe_name = html.escape(str(data.get("name", "User")))
    safe_event_id = html.escape(event_id)

    if data.get("expired"):
        return HTMLResponse(
            content=f"""<!DOCTYPE html><html><head><meta name="robots" content="noindex,nofollow">
            <meta name="viewport" content="width=device-width,initial-scale=1"><title>SheSafe - Link Expired</title></head>
            <body style="font-family:Arial,sans-serif;background:#F6F3F8;padding:32px;text-align:center;color:#1F1A2E;">
            <div style="max-width:480px;margin:0 auto;background:#fff;padding:24px;border-radius:14px;">
              <h2>Live Tracking Ended</h2>
              <p>Live tracking for <strong>{safe_name}</strong> has ended and this public link has expired for privacy.</p>
            </div></body></html>""",
            status_code=200,
        )

    is_active = data["active"]
    is_test = data["is_test"]
    lost_signal = data["lost_signal"]
    last_loc = data.get("last_location") or {}
    lat = last_loc.get("lat")
    lng = last_loc.get("lng")
    user_phone = html.escape(str(data.get("user_phone") or ""))
    police = data.get("nearest_police") or {}
    police_name = html.escape(str(police.get("name") or ""))
    police_phone = html.escape(str(police.get("phone") or ""))
    police_dist = html.escape(str(police.get("distance_km") or ""))
    police_lat = police.get("lat")
    police_lng = police.get("lng")

    map_src = (
        f"https://maps.google.com/maps?q={lat},{lng}&z=15&output=embed"
        if lat is not None and lng is not None
        else ""
    )

    practice_banner = (
        '<div style="background:#FFF3CD;color:#664D03;padding:12px;text-align:center;font-weight:bold;">'
        "PRACTICE MODE (TEST SOS) — This is a drill alert."
        "</div>"
        if is_test
        else ""
    )
    signal_banner = (
        '<div id="signalBanner" style="background:#FFE5E5;color:#900;padding:10px;text-align:center;font-weight:bold;">'
        "Signal lost for over 3 minutes — showing last known location."
        "</div>"
        if lost_signal
        else '<div id="signalBanner" style="display:none;background:#FFE5E5;color:#900;padding:10px;text-align:center;font-weight:bold;">Signal lost for over 3 minutes — showing last known location.</div>'
    )

    police_card = ""
    if police_name:
        p_call = (
            f'<a href="tel:{police_phone}" style="background:#3B2A7A;color:#fff;padding:8px 14px;border-radius:8px;text-decoration:none;font-weight:bold;margin-right:8px;">Call {police_phone}</a>'
            if police_phone
            else '<a href="tel:112" style="background:#3B2A7A;color:#fff;padding:8px 14px;border-radius:8px;text-decoration:none;font-weight:bold;margin-right:8px;">Call 112</a>'
        )
        p_nav = (
            f'<a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination={police_lat},{police_lng}" style="background:#eee;color:#1F1A2E;padding:8px 14px;border-radius:8px;text-decoration:none;font-weight:bold;">Navigate</a>'
            if police_lat is not None and police_lng is not None
            else ""
        )
        police_card = f"""<div style="background:#F6F3F8;padding:14px;border-radius:10px;margin-top:14px;">
          <div style="font-weight:bold;margin-bottom:6px;">Nearest Police Station</div>
          <div>{police_name} ({police_dist} km)</div>
          <div style="margin-top:10px;">{p_call}{p_nav}</div>
        </div>"""

    html_content = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="robots" content="noindex,nofollow" />
  <title>SheSafe Live Tracking — {safe_name}</title>
  <style>
    body {{ font-family: -apple-system, BlinkMacSystemFont, Arial, sans-serif; background:#F6F3F8; color:#1F1A2E; margin:0; padding:14px; }}
    .card {{ max-width:680px; margin:0 auto; background:#fff; border-radius:14px; overflow:hidden; box-shadow:0 2px 12px rgba(0,0,0,0.08); }}
    .hdr {{ padding:16px 20px; color:#fff; background:{'#D3202F' if is_active else '#1E7E34'}; }}
    .body {{ padding:18px 20px; }}
    .btn {{ display:inline-block; padding:10px 16px; border-radius:10px; border:none; font-weight:bold; cursor:pointer; text-decoration:none; margin:4px 6px 4px 0; font-size:15px; }}
    .btn-primary {{ background:#3B2A7A; color:#fff; }}
    .btn-danger {{ background:#D3202F; color:#fff; }}
    .btn-resp {{ background:#EFEAF8; color:#3B2A7A; border:1px solid #D3C8EC; }}
    iframe {{ width:100%; height:320px; border:0; border-radius:10px; background:#eee; }}
    .meta {{ font-size:14px; color:#555; margin:8px 0; }}
    .resp-item {{ background:#F6F3F8; padding:8px 12px; border-radius:8px; margin-top:6px; font-size:14px; }}
  </style>
</head>
<body>
  <div class="card">
    {practice_banner}
    <div id="statusHdr" class="hdr">
      <div style="font-size:13px;opacity:0.9;">SheSafe Live Emergency Tracking</div>
      <h1 style="margin:4px 0 0;font-size:22px;">{safe_name} — <span id="statusText">{'SOS ACTIVE' if is_active else 'SAFE / ENDED'}</span></h1>
    </div>
    {signal_banner}
    <div class="body">
      <div class="meta">Last update: <strong id="lastUpdated">{html.escape(str(data.get('last_location_at') or 'Waiting for GPS...'))}</strong></div>
      <div style="margin:10px 0;">
        {f'<a class="btn btn-danger" href="tel:{user_phone}">Call {safe_name}</a>' if user_phone else ''}
        <a class="btn btn-primary" href="tel:112">Call Police 112</a>
        <a id="gmapsLink" class="btn btn-resp" target="_blank" rel="noopener" href="{f'https://maps.google.com/?q={lat},{lng}' if lat is not None else '#'}">Open in Google Maps</a>
      </div>
      <div id="mapWrap" style="margin-top:12px;">
        {f'<iframe id="mapFrame" loading="lazy" src="{html.escape(map_src, quote=True)}"></iframe>' if map_src else '<div style="padding:24px;background:#F6F3F8;border-radius:10px;text-align:center;">Location coordinates not yet received.</div>'}
      </div>
      {police_card}
      <div style="margin-top:18px;border-top:1px solid #eee;padding-top:14px;">
        <div style="font-weight:bold;margin-bottom:8px;">Respond so she knows help is coming:</div>
        <button class="btn btn-resp" onclick="sendResponse('seen')">I have seen this</button>
        <button class="btn btn-resp" onclick="sendResponse('on_my_way')">I'm on my way</button>
        <button class="btn btn-resp" onclick="sendResponse('called_police')">I called the police</button>
        <div id="respMsg" class="meta"></div>
        <div id="respList" style="margin-top:10px;"></div>
      </div>
    </div>
  </div>

<script>
const EVENT_ID = "{safe_event_id}";
const LABELS = {{ seen: "has seen this", on_my_way: "is on the way", called_police: "called the police" }};

function escapeHtml(s) {{
  return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}}

function renderResponses(list) {{
  const el = document.getElementById("respList");
  if (!list || !list.length) {{ el.innerHTML = ""; return; }}
  el.innerHTML = list.slice().reverse().map(r =>
    `<div class="resp-item"><strong>${{escapeHtml(r.responder_name)}}</strong>: ${{escapeHtml(LABELS[r.status] || r.status)}}</div>`
  ).join("");
}}

async function sendResponse(status) {{
  let name = localStorage.getItem("shesafe_responder_name") || "";
  if (!name) {{
    name = prompt("Please enter your name so she knows who responded:") || "";
    name = name.trim();
    if (!name) return;
    localStorage.setItem("shesafe_responder_name", name);
  }}
  const res = await fetch(`/track/${{EVENT_ID}}/response`, {{
    method: "POST",
    headers: {{ "Content-Type": "application/json" }},
    body: JSON.stringify({{ responder_name: name, status }})
  }});
  if (res.ok) {{
    document.getElementById("respMsg").textContent = "Response sent!";
    refreshData();
  }}
}}

let lastLat = {lat if lat is not None else 'null'};
let lastLng = {lng if lng is not None else 'null'};

async function refreshData() {{
  try {{
    const res = await fetch(`/track/${{EVENT_ID}}/data`);
    if (!res.ok) return;
    const d = await res.json();
    if (d.expired) {{ window.location.reload(); return; }}
    document.getElementById("statusText").textContent = d.active ? "SOS ACTIVE" : "SAFE / ENDED";
    document.getElementById("statusHdr").style.background = d.active ? "#D3202F" : "#1E7E34";
    document.getElementById("signalBanner").style.display = d.lost_signal ? "block" : "none";
    if (d.last_location_at) {{
      document.getElementById("lastUpdated").textContent = new Date(d.last_location_at).toLocaleString();
    }}
    if (d.last_location && d.last_location.lat != null && d.last_location.lng != null) {{
      const nLat = d.last_location.lat;
      const nLng = d.last_location.lng;
      document.getElementById("gmapsLink").href = `https://maps.google.com/?q=${{nLat}},${{nLng}}`;
      if (nLat !== lastLat || nLng !== lastLng) {{
        lastLat = nLat; lastLng = nLng;
        const frame = document.getElementById("mapFrame");
        const src = `https://maps.google.com/maps?q=${{nLat}},${{nLng}}&z=15&output=embed`;
        if (frame) {{ frame.src = src; }}
        else {{
          document.getElementById("mapWrap").innerHTML = `<iframe id="mapFrame" loading="lazy" src="${{src}}"></iframe>`;
        }}
      }}
    }}
    renderResponses(d.responses || []);
  }} catch (e) {{}}
}}

refreshData();
setInterval(refreshData, 10000);
</script>
</body>
</html>"""
    return HTMLResponse(content=html_content, status_code=200)
