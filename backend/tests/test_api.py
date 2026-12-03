import asyncio
from datetime import datetime, timedelta, timezone
import os
import sys
from pathlib import Path
from typing import Any, Dict, List
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import get_settings
from app.db import db_manager
from app.main import create_app
from app.security import rate_limiter
from app.services.background_tasks import (
    run_retention_cleanup_once,
    run_signal_and_followup_once,
    run_timer_escalation_once,
)
from app.services.places import clear_places_cache
from tests.mock_db import AsyncMockDatabase


@pytest.fixture()
def test_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("DEV_OTP", "true")
    monkeypatch.setenv("JWT_SECRET", "test-secret-key-minimum-32-characters-long")
    monkeypatch.setenv("PUBLIC_BASE_URL", "https://shesafe.example.com")
    monkeypatch.setenv("UPLOADS_DIR", str(tmp_path / "uploads"))
    monkeypatch.setenv("SMTP_HOST", "")
    monkeypatch.setenv("TWILIO_SID", "")
    get_settings.cache_clear()

    rate_limiter.reset()
    clear_places_cache()

    mock_db = AsyncMockDatabase("shesafe_test")
    db_manager.set_test_db(mock_db)

    app = create_app()
    with TestClient(app) as client:
        yield client, mock_db

    db_manager.set_test_db(None)
    get_settings.cache_clear()


def _register_sample(client: TestClient, phone: str = "+919876543210", email: str = "ananya@example.com") -> dict:
    resp = client.post(
        "/register",
        json={
            "name": "Ananya Sharma",
            "phone": phone,
            "father_name": "Rajesh Sharma",
            "mother_name": "Sunita Sharma",
            "permanent_address": {
                "house_street": "12 MG Road",
                "city_village": "Jaipur",
                "district": "Jaipur",
                "state": "Rajasthan",
                "pincode": "302001",
            },
            "email": email,
            "blood_group": "O+",
            "medical_notes": "None",
            "language": "en",
        },
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def test_system_endpoints_and_docs(test_client):
    client, _ = test_client
    assert client.get("/").status_code == 200
    assert "SheSafe" in client.get("/").text
    assert client.get("/static/styles.css").status_code == 200
    assert client.get("/static/app.js").status_code == 200
    assert client.get("/health").status_code == 200
    assert client.get("/ready").status_code == 200
    assert client.get("/docs").status_code == 200
    priv = client.get("/privacy")
    assert priv.status_code == 200
    assert "30 days" in priv.text
    terms = client.get("/terms")
    assert terms.status_code == 200
    assert "112" in terms.text


def test_register_profile_and_duplicate_phone(test_client):
    client, _ = test_client
    data = _register_sample(client)
    token = data["token"]
    assert data["user"]["name"] == "Ananya Sharma"

    # Duplicate phone rejected
    dup = client.post("/register", json={"name": "Other", "phone": "9876543210"})
    assert dup.status_code == 409

    headers = {"Authorization": f"Bearer {token}"}
    me = client.get("/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["phone"] == "+919876543210"

    upd = client.put("/me", headers=headers, json={"blood_group": "A+", "language": "hi"})
    assert upd.status_code == 200
    assert upd.json()["blood_group"] == "A+"
    assert upd.json()["language"] == "hi"


def test_contacts_crud_validation_and_max_five(test_client):
    client, _ = test_client
    token = _register_sample(client)["token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Require at least phone or email
    bad = client.post("/contacts", headers=headers, json={"name": "NoWay"})
    assert bad.status_code == 422

    # Email-only contact allowed
    c1 = client.post(
        "/contacts",
        headers=headers,
        json={"name": "Mom", "phone": "9811111111", "email": "mom@example.com", "relation": "Mother", "is_primary": True},
    )
    assert c1.status_code == 201
    c1_id = c1.json()["contact_id"]
    assert c1.json()["phone"] == "+919811111111"

    for idx in range(4):
        r = client.post(
            "/contacts",
            headers=headers,
            json={"name": f"Friend {idx}", "email": f"f{idx}@example.com"},
        )
        assert r.status_code == 201

    # 6th contact rejected
    c6 = client.post("/contacts", headers=headers, json={"name": "Sixth", "phone": "+919822222222"})
    assert c6.status_code == 400

    # Update & delete
    u = client.put(f"/contacts/{c1_id}", headers=headers, json={"relation": "Maa"})
    assert u.status_code == 200
    assert u.json()["relation"] == "Maa"

    d = client.delete(f"/contacts/{c1_id}", headers=headers)
    assert d.status_code == 200


def test_otp_restore_and_token_invalidation(test_client):
    client, mock_db = test_client
    reg = _register_sample(client)
    old_token = reg["token"]
    old_headers = {"Authorization": f"Bearer {old_token}"}

    client.post("/contacts", headers=old_headers, json={"name": "Dad", "phone": "+919900000001"})

    req_otp = client.post("/auth/request-otp", json={"phone": "+919876543210"})
    assert req_otp.status_code == 200

    otp_doc = asyncio.get_event_loop().run_until_complete(mock_db.otps.find_one({"phone": "+919876543210"}))
    assert otp_doc is not None
    code = otp_doc["code"]

    # Wrong code fails
    bad = client.post("/auth/verify-otp", json={"phone": "+919876543210", "code": "000000"})
    assert bad.status_code == 400

    # Correct code restores profile + contacts and rotates token
    ok = client.post("/auth/verify-otp", json={"phone": "+919876543210", "code": code})
    assert ok.status_code == 200
    new_token = ok.json()["token"]
    assert new_token != old_token
    assert len(ok.json()["contacts"]) == 1

    # Old token is now invalid
    assert client.get("/me", headers=old_headers).status_code == 401
    assert client.get("/me", headers={"Authorization": f"Bearer {new_token}"}).status_code == 200

    # Logout all other devices
    lo = client.post("/auth/logout-other-devices", headers={"Authorization": f"Bearer {new_token}"})
    assert lo.status_code == 200
    newest_token = lo.json()["token"]
    assert client.get("/me", headers={"Authorization": f"Bearer {new_token}"}).status_code == 401
    assert client.get("/me", headers={"Authorization": f"Bearer {newest_token}"}).status_code == 200


def test_sos_lifecycle_tracking_responses_and_audio(test_client):
    client, mock_db = test_client
    token = _register_sample(client)["token"]
    headers = {"Authorization": f"Bearer {token}"}
    client.post("/contacts", headers=headers, json={"name": "Ravi", "phone": "+919811122233", "is_primary": True})

    fake_places = [
        {"name": "Central Police Station", "lat": 28.615, "lng": 77.21, "distance_km": 0.8, "phone": "011-23456789"}
    ]
    with patch("app.routes.sos.fetch_nearby_places", new=AsyncMock(return_value=fake_places)):
        sos_resp = client.post(
            "/sos",
            headers=headers,
            json={"lat": 28.6139, "lng": 77.209, "client_event_id": "offline-1"},
        )
    assert sos_resp.status_code == 201
    sos_data = sos_resp.json()
    event_id = sos_data["event_id"]
    assert "EMERGENCY! Ananya Sharma needs urgent help." in sos_data["alert_message"]
    assert "Central Police Station" in sos_data["alert_message"]

    # Idempotent offline retry returns same event_id
    retry_resp = client.post(
        "/sos",
        headers=headers,
        json={"lat": 28.6139, "lng": 77.209, "client_event_id": "offline-1"},
    )
    assert retry_resp.status_code == 201
    assert retry_resp.json()["event_id"] == event_id

    # Location update
    loc_resp = client.post(
        f"/sos/{event_id}/location",
        headers=headers,
        json={"lat": 28.6145, "lng": 77.2095, "battery_level": 80},
    )
    assert loc_resp.status_code == 200
    assert loc_resp.json()["trail_count"] == 2

    # Audio upload + list + download
    aud = client.post(
        f"/sos/{event_id}/audio",
        headers=headers,
        files={"file": ("chunk1.m4a", b"FAKEAUDIOBYTES1234", "audio/m4a")},
    )
    assert aud.status_code == 200
    audio_id = aud.json()["audio_id"]

    aud_list = client.get(f"/sos/{event_id}/audio", headers=headers)
    assert aud_list.status_code == 200
    assert len(aud_list.json()) == 1

    aud_dl = client.get(f"/sos/{event_id}/audio/{audio_id}", headers=headers)
    assert aud_dl.status_code == 200
    assert aud_dl.content == b"FAKEAUDIOBYTES1234"

    # Public tracking page + JSON + contact response
    page = client.get(f"/track/{event_id}")
    assert page.status_code == 200
    assert 'name="robots" content="noindex,nofollow"' in page.text

    resp_post = client.post(
        f"/track/{event_id}/response",
        json={"responder_name": "Ravi", "status": "on_my_way"},
    )
    assert resp_post.status_code == 201

    track_json = client.get(f"/track/{event_id}/data")
    assert track_json.status_code == 200
    assert track_json.json()["responses"][0]["responder_name"] == "Ravi"

    # Battery low alert
    bat = client.post(
        f"/sos/{event_id}/battery-alert",
        headers=headers,
        json={"lat": 28.6145, "lng": 77.2095, "battery_level": 8},
    )
    assert bat.status_code == 200
    assert bat.json()["sent"] is True

    # Stop SOS
    stop = client.post(f"/sos/{event_id}/stop", headers=headers, json={})
    assert stop.status_code == 200
    assert "is now safe" in stop.json()["safe_message"]

    # History contains event
    hist = client.get("/sos", headers=headers)
    assert hist.status_code == 200
    assert len(hist.json()) == 1

    # Simulate expiry after TRACKING_EXPIRY_HOURS
    old_stop = datetime.now(timezone.utc) - timedelta(hours=10)
    asyncio.get_event_loop().run_until_complete(
        mock_db.sos_events.update_one({"event_id": event_id}, {"$set": {"stopped_at": old_stop}})
    )
    expired_data = client.get(f"/track/{event_id}/data").json()
    assert expired_data["expired"] is True


def test_email_alerts_with_mocked_smtp(test_client, monkeypatch: pytest.MonkeyPatch):
    client, _ = test_client
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_USER", "alerts@example.com")
    monkeypatch.setenv("SMTP_PASSWORD", "app-password")
    get_settings.cache_clear()

    token = _register_sample(client, email="user@example.com")["token"]
    headers = {"Authorization": f"Bearer {token}"}
    client.post("/contacts", headers=headers, json={"name": "Mom", "email": "mom@example.com", "phone": "+919811111111"})
    client.post("/contacts", headers=headers, json={"name": "NoEmail", "phone": "+919811111112"})

    sent_calls: List[str] = []

    async def fake_smtp_send(to_email: str, subject: str, text_body: str, html_body: str):
        sent_calls.append(to_email)

    with patch("app.services.email_service._send_via_smtp", side_effect=fake_smtp_send), patch(
        "app.routes.sos.fetch_nearby_places", new=AsyncMock(return_value=[])
    ):
        r = client.post("/sos", headers=headers, json={"lat": 28.61, "lng": 77.20})
        assert r.status_code == 201

    # Mom + user's own email copy; NoEmail skipped
    assert set(sent_calls) == {"mom@example.com", "user@example.com"}

    # Test SOS mode sends ONLY to user's own email
    sent_calls.clear()
    with patch("app.services.email_service._send_via_smtp", side_effect=fake_smtp_send), patch(
        "app.routes.sos.fetch_nearby_places", new=AsyncMock(return_value=[])
    ):
        tr = client.post("/sos", headers=headers, json={"lat": 28.61, "lng": 77.20, "is_test": True})
        assert tr.status_code == 201
        test_event_id = tr.json()["event_id"]

    assert sent_calls == ["user@example.com"]
    assert "TEST - this is a practice alert" in tr.json()["alert_message"]
    assert "PRACTICE MODE" in client.get(f"/track/{test_event_id}").text

    # SMTP failure must NOT break SOS
    async def failing_smtp(*args, **kwargs):
        raise RuntimeError("SMTP down")

    with patch("app.services.email_service._send_via_smtp", side_effect=failing_smtp), patch(
        "app.routes.sos.fetch_nearby_places", new=AsyncMock(return_value=[])
    ):
        fail_sos = client.post("/sos", headers=headers, json={"lat": 28.61, "lng": 77.20})
        assert fail_sos.status_code == 201


def test_timers_background_escalation_and_delete_account(test_client):
    client, mock_db = test_client
    token = _register_sample(client)["token"]
    headers = {"Authorization": f"Bearer {token}"}
    client.post("/contacts", headers=headers, json={"name": "Sister", "phone": "+919833333333"})

    # Create, extend, arrive
    t1 = client.post(
        "/timers",
        headers=headers,
        json={"duration_minutes": 15, "note": "Going to college", "notify_contacts": True, "lat": 28.6, "lng": 77.2},
    )
    assert t1.status_code == 201
    t1_id = t1.json()["timer_id"]

    ext = client.post(f"/timers/{t1_id}/extend", headers=headers, json={"extra_minutes": 10})
    assert ext.status_code == 200
    assert ext.json()["duration_minutes"] == 25

    arr = client.post(f"/timers/{t1_id}/arrived", headers=headers)
    assert arr.status_code == 200
    assert arr.json()["status"] == "arrived"

    # Expired timer escalated by background watcher
    t2 = client.post("/timers", headers=headers, json={"duration_minutes": 10, "lat": 28.61, "lng": 77.21})
    t2_id = t2.json()["timer_id"]
    past_end = datetime.now(timezone.utc) - timedelta(minutes=5)
    asyncio.get_event_loop().run_until_complete(
        mock_db.timers.update_one({"timer_id": t2_id}, {"$set": {"end_time": past_end}})
    )
    with patch("app.services.background_tasks.fetch_nearby_places", new=AsyncMock(return_value=[])):
        esc = asyncio.get_event_loop().run_until_complete(run_timer_escalation_once(mock_db))
    assert esc == 1

    updated_timer = asyncio.get_event_loop().run_until_complete(mock_db.timers.find_one({"timer_id": t2_id}))
    assert updated_timer["status"] == "escalated"

    # Delete account cleans everything
    del_resp = client.delete("/me", headers=headers)
    assert del_resp.status_code == 200
    assert asyncio.get_event_loop().run_until_complete(mock_db.users.count_documents({})) == 0
    assert asyncio.get_event_loop().run_until_complete(mock_db.contacts.count_documents({})) == 0
    assert asyncio.get_event_loop().run_until_complete(mock_db.sos_events.count_documents({})) == 0
    assert asyncio.get_event_loop().run_until_complete(mock_db.timers.count_documents({})) == 0


def test_nearby_police_and_retention_cleanup(test_client, tmp_path: Path):
    client, mock_db = test_client
    sample_overpass = {
        "elements": [
            {
                "type": "node",
                "lat": 28.614,
                "lon": 77.21,
                "tags": {"name": "Connaught Place PS", "phone": "011-23412345", "opening_hours": "24/7"},
            }
        ]
    }

    class FakeResp:
        status_code = 200

        def raise_for_status(self):
            return None

        def json(self):
            return sample_overpass

    with patch("app.services.places.httpx.AsyncClient.post", new=AsyncMock(return_value=FakeResp())):
        res = client.get("/nearby/police?lat=28.6139&lng=77.2090")
    assert res.status_code == 200
    body = res.json()
    assert body["count"] == 1
    assert body["results"][0]["name"] == "Connaught Place PS"

    # Retention cleanup removes old audio file + trail
    dummy_audio = tmp_path / "old_chunk.m4a"
    dummy_audio.write_bytes(b"OLD")
    old_date = datetime.now(timezone.utc) - timedelta(days=45)
    asyncio.get_event_loop().run_until_complete(
        mock_db.sos_events.insert_one(
            {
                "event_id": "old_ev_1",
                "user_id": "u1",
                "active": False,
                "created_at": old_date,
                "trail": [{"lat": 28.6, "lng": 77.2, "ts": old_date}],
                "audio_files": [{"audio_id": "a1", "file_path": str(dummy_audio)}],
            }
        )
    )
    cleaned = asyncio.get_event_loop().run_until_complete(run_retention_cleanup_once(mock_db))
    assert cleaned == 1
    assert not dummy_audio.exists()


def test_security_headers_xss_escaping_and_lost_signal(test_client, monkeypatch: pytest.MonkeyPatch):
    client, mock_db = test_client
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_USER", "alerts@example.com")
    monkeypatch.setenv("SMTP_PASSWORD", "app-password")
    get_settings.cache_clear()

    # Security headers present
    h = client.get("/health")
    assert h.headers.get("x-content-type-options") == "nosniff"
    assert h.headers.get("x-frame-options") == "DENY"

    # Register user with HTML-like payload to verify escaping
    reg = client.post(
        "/register",
        json={
            "name": "<script>alert(1)</script>",
            "phone": "+919876001122",
            "email": "xss@example.com",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    captured_html: List[str] = []

    async def capture_smtp(to_email: str, subject: str, text_body: str, html_body: str):
        captured_html.append(html_body)

    with patch("app.services.email_service._send_via_smtp", side_effect=capture_smtp), patch(
        "app.routes.sos.fetch_nearby_places", new=AsyncMock(return_value=[])
    ):
        sos = client.post("/sos", headers=headers, json={"lat": 28.61, "lng": 77.20, "client_event_id": "seq-1"})
        assert sos.status_code == 201
        event_id = sos.json()["event_id"]

    # Script tag must be escaped in email and public tracking HTML
    assert captured_html and "<script>alert(1)</script>" not in captured_html[0]
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in captured_html[0]
    page = client.get(f"/track/{event_id}")
    assert "<script>alert(1)</script>" not in page.text
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in page.text

    # Simulate 6 minutes elapsed with no location update -> lost_signal + 5-min followup email
    six_min_ago = datetime.now(timezone.utc) - timedelta(minutes=6)
    asyncio.get_event_loop().run_until_complete(
        mock_db.sos_events.update_one(
            {"event_id": event_id},
            {"$set": {"created_at": six_min_ago, "last_location_at": six_min_ago}},
        )
    )
    captured_html.clear()
    with patch("app.services.email_service._send_via_smtp", side_effect=capture_smtp):
        asyncio.get_event_loop().run_until_complete(run_signal_and_followup_once(mock_db))
    ev_after = asyncio.get_event_loop().run_until_complete(mock_db.sos_events.find_one({"event_id": event_id}))
    assert ev_after["lost_signal"] is True
    assert ev_after["followup_email_sent"] is True
    assert len(captured_html) == 1


def test_regression_empty_stop_body_whitespace_names_and_safe_trip_no_sos_email(
    test_client, monkeypatch: pytest.MonkeyPatch
):
    client, mock_db = test_client
    monkeypatch.setenv("SMTP_HOST", "smtp.example.com")
    monkeypatch.setenv("SMTP_USER", "alerts@example.com")
    monkeypatch.setenv("SMTP_PASSWORD", "app-password")
    get_settings.cache_clear()

    token = _register_sample(client, email="safe@example.com")["token"]
    headers = {"Authorization": f"Bearer {token}"}
    c = client.post("/contacts", headers=headers, json={"name": "Mom", "email": "mom@example.com"}).json()

    # Whitespace-only name rejected on PUT /me and PUT /contacts
    assert client.put("/me", headers=headers, json={"name": "   "}).status_code == 422
    assert client.put(f"/contacts/{c['contact_id']}", headers=headers, json={"name": "  "}).status_code == 422

    # Start Safe Trip with notify_contacts=True, then verify 5-min followup/lost_signal skips source='safe_trip'
    trip = client.post(
        "/timers",
        headers=headers,
        json={"duration_minutes": 30, "notify_contacts": True, "lat": 28.61, "lng": 77.20},
    )
    assert trip.status_code == 201
    six_min_ago = datetime.now(timezone.utc) - timedelta(minutes=6)
    asyncio.get_event_loop().run_until_complete(
        mock_db.sos_events.update_many(
            {"source": "safe_trip"},
            {"$set": {"created_at": six_min_ago, "last_location_at": six_min_ago}},
        )
    )
    sent_calls: List[str] = []

    async def capture_smtp(to_email: str, subject: str, text_body: str, html_body: str):
        sent_calls.append(to_email)

    with patch("app.services.email_service._send_via_smtp", side_effect=capture_smtp):
        asyncio.get_event_loop().run_until_complete(run_signal_and_followup_once(mock_db))
    assert sent_calls == []

    # Empty 0-byte audio upload rejected with 400
    with patch("app.routes.sos.fetch_nearby_places", new=AsyncMock(return_value=[])):
        sos = client.post("/sos", headers=headers, json={"lat": 28.61, "lng": 77.20})
    eid = sos.json()["event_id"]
    empty_aud = client.post(
        f"/sos/{eid}/audio",
        headers=headers,
        files={"file": ("empty.m4a", b"", "audio/m4a")},
    )
    assert empty_aud.status_code == 400

    # Stop SOS with completely empty POST body (no JSON payload) works
    stop_empty = client.post(f"/sos/{eid}/stop", headers=headers)
    assert stop_empty.status_code == 200
    assert stop_empty.json()["stopped"] is True


