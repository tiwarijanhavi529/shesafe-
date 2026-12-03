"""Async 200-simulated-user load test runner against FastAPI ASGI app (no external server required)."""
import asyncio
import secrets
import sys
import time
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.config import get_settings
from app.db import db_manager
from app.main import create_app
from app.security import rate_limiter
from tests.mock_db import AsyncMockDatabase


async def simulate_user(client: httpx.AsyncClient, idx: int, results: list) -> None:
    phone = f"+919{100000000 + idx}"
    ip_hdr = {"X-Forwarded-For": f"10.0.{idx // 250}.{(idx % 250) + 1}"}
    t0 = time.perf_counter()
    reg = await client.post("/register", json={"name": f"User {idx}", "phone": phone}, headers=ip_hdr)
    if reg.status_code != 201:
        results.append(("register", reg.status_code, time.perf_counter() - t0))
        return
    token = reg.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    t1 = time.perf_counter()
    sos = await client.post("/sos", headers=headers, json={"lat": 28.6139, "lng": 77.2090, "is_test": True})
    results.append(("sos", sos.status_code, time.perf_counter() - t1))
    if sos.status_code != 201:
        return
    event_id = sos.json()["event_id"]

    t2 = time.perf_counter()
    loc = await client.post(
        f"/sos/{event_id}/location",
        headers=headers,
        json={"lat": 28.6145, "lng": 77.2095},
    )
    results.append(("location", loc.status_code, time.perf_counter() - t2))


async def main() -> None:
    rate_limiter.reset()
    db_manager.set_test_db(AsyncMockDatabase("shesafe_loadtest"))
    app = create_app()
    results: list = []

    with patch("app.routes.sos.fetch_nearby_places", new=AsyncMock(return_value=[])):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            start = time.perf_counter()
            await asyncio.gather(*(simulate_user(client, i, results) for i in range(200)))
            elapsed = time.perf_counter() - start

    sos_lats = sorted(lat for kind, code, lat in results if kind == "sos" and code == 201)
    loc_lats = sorted(lat for kind, code, lat in results if kind == "location" and code == 200)
    errors = [(kind, code) for kind, code, _ in results if code not in (200, 201)]

    print(f"200 simulated users completed in {elapsed:.2f}s")
    print(f"SOS 201 count: {len(sos_lats)}/200, p50={sos_lats[len(sos_lats)//2]*1000:.1f}ms, p95={sos_lats[int(len(sos_lats)*0.95)]*1000:.1f}ms")
    print(f"Location 200 count: {len(loc_lats)}/200, p50={loc_lats[len(loc_lats)//2]*1000:.1f}ms, p95={loc_lats[int(len(loc_lats)*0.95)]*1000:.1f}ms")
    print(f"Errors: {len(errors)}")


if __name__ == "__main__":
    asyncio.run(main())
