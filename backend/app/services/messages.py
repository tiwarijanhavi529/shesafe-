from typing import Any, Dict, Optional


def format_address_dict(addr: Any) -> str:
    if not addr:
        return ""
    if isinstance(addr, str):
        return addr.strip()
    if isinstance(addr, dict):
        parts = [
            str(addr.get("house_street", "")).strip(),
            str(addr.get("city_village", "")).strip(),
            str(addr.get("district", "")).strip(),
            str(addr.get("state", "")).strip(),
            str(addr.get("pincode", "")).strip(),
        ]
        return ", ".join([p for p in parts if p])
    return ""


def build_maps_link(lat: Optional[float], lng: Optional[float]) -> Optional[str]:
    if lat is None or lng is None:
        return None
    return f"https://maps.google.com/?q={lat:.6f},{lng:.6f}"


def build_sos_sms_message(
    user: Dict[str, Any],
    lat: Optional[float],
    lng: Optional[float],
    tracking_url: str,
    nearest_police: Optional[Dict[str, Any]] = None,
    is_test: bool = False,
    location_unavailable: bool = False,
    location_is_last_known: bool = False,
) -> str:
    lang = user.get("language", "en")
    name = (user.get("name") or "").strip() or "User"
    father = (user.get("father_name") or "").strip()
    mother = (user.get("mother_name") or "").strip()
    addr = format_address_dict(user.get("permanent_address"))
    maps_link = build_maps_link(lat, lng)

    lines = []
    if lang == "hi":
        if is_test:
            lines.append("TEST - यह केवल अभ्यास अलर्ट है।")
        lines.append(f"आपातकाल! {name} को तुरंत मदद चाहिए।")
        if father or mother:
            parents = " / ".join([p for p in [father, mother] if p])
            lines.append(f"माता-पिता: {parents}")
        if addr:
            lines.append(f"पता: {addr}")
        if maps_link:
            loc_label = "अंतिम ज्ञात स्थान" if location_is_last_known else "वर्तमान स्थान"
            lines.append(f"{loc_label}: {maps_link}")
        elif location_unavailable:
            lines.append("स्थान उपलब्ध नहीं है।")
        if tracking_url:
            lines.append(f"लाइव लोकेशन: {tracking_url}")
        if nearest_police and nearest_police.get("name"):
            p_parts = [nearest_police["name"]]
            if nearest_police.get("phone"):
                p_parts.append(nearest_police["phone"])
            if nearest_police.get("distance_km") is not None:
                p_parts.append(f"{nearest_police['distance_km']} km")
            lines.append("नजदीकी थाना: " + ", ".join(p_parts))
        lines.append("कृपया तुरंत उन्हें या पुलिस (112) को कॉल करें।")
    else:
        if is_test:
            lines.append("TEST - this is a practice alert.")
        lines.append(f"EMERGENCY! {name} needs urgent help.")
        if father or mother:
            parents = " / ".join([p for p in [father, mother] if p])
            lines.append(f"Parents: {parents}")
        if addr:
            lines.append(f"Home address: {addr}")
        if maps_link:
            loc_label = "Last known location" if location_is_last_known else "Current location"
            lines.append(f"{loc_label}: {maps_link}")
        elif location_unavailable:
            lines.append("Location unavailable.")
        if tracking_url:
            lines.append(f"Live location: {tracking_url}")
        if nearest_police and nearest_police.get("name"):
            p_parts = [nearest_police["name"]]
            if nearest_police.get("phone"):
                p_parts.append(nearest_police["phone"])
            if nearest_police.get("distance_km") is not None:
                p_parts.append(f"{nearest_police['distance_km']} km")
            lines.append("Nearest police station: " + ", ".join(p_parts))
        lines.append("Please call her or the police (112) immediately.")

    return "\n".join(lines)


def build_safe_stopped_message(user: Dict[str, Any], is_test: bool = False) -> str:
    lang = user.get("language", "en")
    name = (user.get("name") or "").strip() or "User"
    prefix = "TEST - " if is_test else ""
    if lang == "hi":
        return f"{prefix}{name} अब सुरक्षित हैं। लाइव ट्रैकिंग बंद कर दी गई है।"
    return f"{prefix}{name} is now safe. Live tracking has ended."


def build_battery_low_message(user: Dict[str, Any], tracking_url: str, battery_level: int) -> str:
    lang = user.get("language", "en")
    name = (user.get("name") or "").strip() or "User"
    if lang == "hi":
        return f"{name} के फोन की बैटरी {battery_level}% से कम है। अंतिम लोकेशन: {tracking_url}"
    return f"{name}'s phone battery is below 10% ({battery_level}%). Last location: {tracking_url}"


def build_trip_start_message(user: Dict[str, Any], duration_minutes: int, note: str, tracking_url: str) -> str:
    lang = user.get("language", "en")
    name = (user.get("name") or "").strip() or "User"
    note_part = f" ({note})" if note else ""
    if lang == "hi":
        return f"{name} ने सुरक्षित यात्रा शुरू की है ({duration_minutes} मिनट{note_part})। लाइव लिंक: {tracking_url}"
    return f"{name} started a Safe Trip ({duration_minutes} min{note_part}). Tracking link: {tracking_url}"


def build_trip_arrived_message(user: Dict[str, Any]) -> str:
    lang = user.get("language", "en")
    name = (user.get("name") or "").strip() or "User"
    if lang == "hi":
        return f"{name} सुरक्षित पहुंच गई हैं। सुरक्षित यात्रा समाप्त।"
    return f"{name} has arrived safely. Safe Trip ended."
