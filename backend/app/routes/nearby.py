from typing import Any, Dict, Literal
from fastapi import APIRouter, Query, Request
from app.security import enforce_rate_limit, get_client_ip
from app.services.places import fetch_nearby_places

router = APIRouter(prefix="/nearby", tags=["nearby"])


@router.get("/police")
async def get_nearby_police(
    request: Request,
    lat: float = Query(..., ge=-90, le=90),
    lng: float = Query(..., ge=-180, le=180),
    category: Literal["police", "hospital", "pharmacy"] = Query(default="police"),
) -> Dict[str, Any]:
    """Fetch nearby police stations (or hospitals/pharmacies) within 5 km via Overpass with 10-min cache."""
    enforce_rate_limit("nearby", get_client_ip(request), max_requests=60, window_seconds=300)
    places = await fetch_nearby_places(lat=lat, lng=lng, category=category)
    return {
        "category": category,
        "count": len(places),
        "results": places,
    }
