import json
import logging
import re
from datetime import datetime, timezone
from typing import Any, Dict


# Patterns for PII scrubbing from logs
PHONE_RE = re.compile(r"\+?\d[\d\s\-]{7,15}\d")
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
COORD_RE = re.compile(r"-?\d{1,3}\.\d{4,}")


def scrub_pii(text: str) -> str:
    """Remove phone numbers, emails, and high-precision coordinates from log strings."""
    if not text:
        return text
    cleaned = EMAIL_RE.sub("[REDACTED_EMAIL]", text)
    cleaned = PHONE_RE.sub("[REDACTED_PHONE]", cleaned)
    cleaned = COORD_RE.sub("[REDACTED_COORD]", cleaned)
    return cleaned


class PIISafeFormatter(logging.Formatter):
    """Structured JSON log formatter that scrubs personal data."""

    def format(self, record: logging.LogRecord) -> str:
        msg = scrub_pii(record.getMessage())
        payload: Dict[str, Any] = {
            "ts": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": msg,
        }
        if record.exc_info:
            payload["exception"] = scrub_pii(self.formatException(record.exc_info))
        return json.dumps(payload, ensure_ascii=False)


def configure_logging() -> None:
    """Configure root and app loggers with structured PII-safe JSON formatting."""
    handler = logging.StreamHandler()
    handler.setFormatter(PIISafeFormatter())

    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(logging.INFO)

    # Quiet noisy third-party access/debug logs that might print query strings
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
    logging.getLogger("httpx").setLevel(logging.WARNING)
