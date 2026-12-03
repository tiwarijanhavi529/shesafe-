import asyncio
import logging
import math
import time
from typing import Any, Dict, List, Optional, Tuple
import httpx

logger = logging.getLogger("shesafe.places")

OVERPASS_URLS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

CACHE_TTL_SECONDS = 600  # 10 minutes
# Key: (rounded_lat, rounded_lng, category) -> (timestamp, list_of_places)
_places_cache: Dict[Tuple[float, float, str], Tuple[float, List[Dict[str, Any]]]] = {}

ALLOWED_CATEGORIES = {
    "police": '["amenity"="police"]',
    "hospital": '["amenity"="hospital"]',
    "pharmacy": '["amenity"="pharmacy"]',
}


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 2)


def clear_places_cache() -> None:
    _places_cache.clear()


def _parse_overpass_elements(
    elements: List[Dict[str, Any]], origin_lat: float, origin_lng: float, category: str
) -> List[Dict[str, Any]]:
    results: List[Dict[str, Any]] = []
    seen = set()
    for el in elements:
        tags = el.get("tags") or {}
        lat = el.get("lat")
        lng = el.get("lon")
        if lat is None or lng is None:
            center = el.get("center") or {}
            lat = center.get("lat")
            lng = center.get("lon")
        if lat is None or lng is None:
            continue

        name = (tags.get("name") or tags.get("name:en") or "").strip()
        if not name:
            if category == "police":
                name = "Police Station"
            elif category == "hospital":
                name = "Hospital"
            else:
                name = "Pharmacy"

        dedup_key = (name.lower(), round(float(lat), 4), round(float(lng), 4))
        if dedup_key in seen:
            continue
        seen.add(dedup_key)

        phone = (
            tags.get("phone")
            or tags.get("contact:phone")
            or tags.get("mobile")
            or tags.get("contact:mobile")
            or ""
        ).strip() or None
        opening_hours = (tags.get("opening_hours") or "").strip() or None

        addr_parts = [
            tags.get("addr:street", ""),
            tags.get("addr:suburb", ""),
            tags.get("addr:city", ""),
        ]
        address = ", ".join([p.strip() for p in addr_parts if p and p.strip()]) or None

        dist = haversine_km(origin_lat, origin_lng, float(lat), float(lng))
        results.append(
            {
                "name": name,
                "lat": float(lat),
                "lng": float(lng),
                "distance_km": dist,
                "phone": phone,
                "opening_hours": opening_hours,
                "category": category,
                "address": address,
            }
        )

    results.sort(key=lambda item: item["distance_km"])
    return results


async def fetch_nearby_places(
    lat: float, lng: float, category: str = "police", radius_m: int = 5000
) -> List[Dict[str, Any]]:
    """Fetch nearby police stations, hospitals, or pharmacies from OSM Overpass with 10-min cache and retry."""
    cat = category if category in ALLOWED_CATEGORIES else "police"
    cache_key = (round(lat, 3), round(lng, 3), cat)
    now = time.monotonic()

    cached = _places_cache.get(cache_key)
    if cached and (now - cached[0]) < CACHE_TTL_SECONDS:
        # Recompute exact distance from caller's coordinates
        places = []
        for item in cached[1]:
            copy = dict(item)
            copy["distance_km"] = haversine_km(lat, lng, item["lat"], item["lng"])
            places.append(copy)
        places.sort(key=lambda x: x["distance_km"])
        return places

    tag_filter = ALLOWED_CATEGORIES[cat]
    query = (
        f"[out:json][timeout:12];"
        f"("
        f"node{tag_filter}(around:{radius_m},{lat},{lng});"
        f"way{tag_filter}(around:{radius_m},{lat},{lng});"
        f"relation{tag_filter}(around:{radius_m},{lat},{lng});"
        f");"
        f"out center 30;"
    )

    last_error: Optional[Exception] = None
    for attempt in range(3):
        url = OVERPASS_URLS[attempt % len(OVERPASS_URLS)]
        try:
            async with httpx.AsyncClient(
                timeout=12.0,
                headers={"User-Agent": "SheSafeSafetyApp/1.0"},
            ) as client:
                resp = await client.post(url, data={"data": query})
                resp.raise_for_status()
                data = resp.json()
                elements = data.get("elements", [])
                parsed = _parse_overpass_elements(elements, lat, lng, cat)
                _places_cache[cache_key] = (now, parsed)
                return parsed
        except Exception as exc:
            last_error = exc
            logger.warning(f"Overpass attempt {attempt + 1} failed: {type(exc).__name__}")
            if attempt == 0:
                await asyncio.sleep(0.6)

    if cached:
        logger.warning("Returning stale places cache after Overpass failure")
        return cached[1]
    logger.error(f"Overpass lookup failed completely: {type(last_error).__name__ if last_error else 'unknown'}")
    return []
