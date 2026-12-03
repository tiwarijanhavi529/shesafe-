from datetime import datetime
import re
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator


PHONE_CLEAN_RE = re.compile(r"[^\d+]")
PHONE_VALID_RE = re.compile(r"^\+?[1-9]\d{7,14}$")


def normalize_phone(value: str) -> str:
    """Normalize a phone string and default 10-digit Indian numbers to +91."""
    cleaned = PHONE_CLEAN_RE.sub("", value.strip())
    if not cleaned:
        raise ValueError("Phone number cannot be empty")
    if not cleaned.startswith("+"):
        if len(cleaned) == 10 and cleaned[0] in "6789":
            cleaned = f"+91{cleaned}"
        elif len(cleaned) == 11 and cleaned.startswith("0"):
            cleaned = f"+91{cleaned[1:]}"
        else:
            cleaned = f"+{cleaned}"
    if not PHONE_VALID_RE.match(cleaned):
        raise ValueError("Invalid phone number format. Include country code, e.g. +919876543210")
    return cleaned


class PermanentAddress(BaseModel):
    house_street: str = Field(default="", max_length=200)
    city_village: str = Field(default="", max_length=120)
    district: str = Field(default="", max_length=120)
    state: str = Field(default="", max_length=120)
    pincode: str = Field(default="", max_length=12)

    def format_one_line(self) -> str:
        parts = [
            self.house_street.strip(),
            self.city_village.strip(),
            self.district.strip(),
            self.state.strip(),
            self.pincode.strip(),
        ]
        return ", ".join([p for p in parts if p])


class UserRegisterRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    phone: str = Field(..., min_length=8, max_length=20)
    father_name: str = Field(default="", max_length=120)
    mother_name: str = Field(default="", max_length=120)
    permanent_address: PermanentAddress = Field(default_factory=PermanentAddress)
    email: Optional[EmailStr] = None
    blood_group: str = Field(default="", max_length=10)
    medical_notes: str = Field(default="", max_length=500)
    language: Literal["en", "hi"] = "en"
    phone_verified: bool = False

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Full name is required")
        return v

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: str) -> str:
        return normalize_phone(v)

    @field_validator("email", mode="before")
    @classmethod
    def empty_email_to_none(cls, v: Any) -> Any:
        if isinstance(v, str) and not v.strip():
            return None
        return v


class UserUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    phone: Optional[str] = Field(default=None, min_length=8, max_length=20)
    father_name: Optional[str] = Field(default=None, max_length=120)
    mother_name: Optional[str] = Field(default=None, max_length=120)
    permanent_address: Optional[PermanentAddress] = None
    email: Optional[EmailStr] = None
    blood_group: Optional[str] = Field(default=None, max_length=10)
    medical_notes: Optional[str] = Field(default=None, max_length=500)
    language: Optional[Literal["en", "hi"]] = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        v = v.strip()
        if not v:
            raise ValueError("Full name cannot be empty")
        return v

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return normalize_phone(v)

    @field_validator("email", mode="before")
    @classmethod
    def empty_email_to_none(cls, v: Any) -> Any:
        if isinstance(v, str) and not v.strip():
            return None
        return v


class ContactCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=20)
    email: Optional[EmailStr] = None
    relation: str = Field(default="", max_length=60)
    is_primary: bool = False

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Contact name is required")
        return v

    @field_validator("phone", mode="before")
    @classmethod
    def validate_phone(cls, v: Any) -> Optional[str]:
        if v is None:
            return None
        if isinstance(v, str):
            s = v.strip()
            if not s:
                return None
            return normalize_phone(s)
        raise ValueError("Invalid phone")

    @field_validator("email", mode="before")
    @classmethod
    def empty_email_to_none(cls, v: Any) -> Any:
        if isinstance(v, str) and not v.strip():
            return None
        return v

    @model_validator(mode="after")
    def require_phone_or_email(self) -> "ContactCreate":
        if not self.phone and not self.email:
            raise ValueError("Each emergency contact must have at least a phone number or an email address")
        return self


class ContactUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=20)
    email: Optional[EmailStr] = None
    relation: Optional[str] = Field(default=None, max_length=60)
    is_primary: Optional[bool] = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        v = v.strip()
        if not v:
            raise ValueError("Contact name cannot be empty")
        return v

    @field_validator("phone", mode="before")
    @classmethod
    def validate_phone(cls, v: Any) -> Optional[str]:
        if v is None:
            return None
        if isinstance(v, str):
            s = v.strip()
            if not s:
                return None
            return normalize_phone(s)
        raise ValueError("Invalid phone")

    @field_validator("email", mode="before")
    @classmethod
    def empty_email_to_none(cls, v: Any) -> Any:
        if isinstance(v, str) and not v.strip():
            return None
        return v


class SOSStartRequest(BaseModel):
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)
    accuracy: Optional[float] = Field(default=None, ge=0, le=50000)
    location_unavailable: bool = False
    location_is_last_known: bool = False
    battery_level: Optional[int] = Field(default=None, ge=0, le=100)
    is_test: bool = False
    client_event_id: Optional[str] = Field(default=None, max_length=80)
    triggered_at: Optional[datetime] = None


class SOSLocationUpdate(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)
    accuracy: Optional[float] = Field(default=None, ge=0, le=50000)
    battery_level: Optional[int] = Field(default=None, ge=0, le=100)
    recorded_at: Optional[datetime] = None


class SOSStopRequest(BaseModel):
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)
    reason: str = Field(default="user_safe", max_length=60)


class BatteryAlertRequest(BaseModel):
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)
    battery_level: int = Field(..., ge=0, le=100)


class TimerCreateRequest(BaseModel):
    duration_minutes: int = Field(..., ge=1, le=720)
    note: str = Field(default="", max_length=240)
    notify_contacts: bool = False
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)


class TimerExtendRequest(BaseModel):
    extra_minutes: int = Field(default=15, ge=5, le=120)


class OTPRequest(BaseModel):
    phone: str = Field(..., min_length=8, max_length=20)

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: str) -> str:
        return normalize_phone(v)


class OTPVerifyRequest(BaseModel):
    phone: str = Field(..., min_length=8, max_length=20)
    code: str = Field(..., min_length=4, max_length=8)

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, v: str) -> str:
        return normalize_phone(v)

    @field_validator("code")
    @classmethod
    def clean_code(cls, v: str) -> str:
        c = v.strip()
        if not c.isdigit():
            raise ValueError("OTP code must contain digits only")
        return c


class TrackResponseRequest(BaseModel):
    responder_name: str = Field(..., min_length=1, max_length=80)
    status: Literal["seen", "on_my_way", "called_police"]

    @field_validator("responder_name")
    @classmethod
    def clean_responder(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Name is required")
        return v


class PoliceStation(BaseModel):
    name: str
    lat: float
    lng: float
    distance_km: float
    phone: Optional[str] = None
    opening_hours: Optional[str] = None
    category: str = "police"
    address: Optional[str] = None
