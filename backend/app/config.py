from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    MONGO_URL: str = "mongodb://localhost:27017"
    DB_NAME: str = "shesafe"
    JWT_SECRET: str = "dev-secret-change-in-production-32-chars-min"
    JWT_EXPIRY_DAYS: int = 365
    CORS_ORIGINS: str = "*"
    ENVIRONMENT: str = "development"
    DEV_OTP: bool = False

    PUBLIC_BASE_URL: str = "http://localhost:8000"

    # Twilio SMS / Verify
    TWILIO_SID: str = ""
    TWILIO_TOKEN: str = ""
    TWILIO_FROM: str = ""
    TWILIO_VERIFY_SID: str = ""

    # Email (SMTP / Resend / SendGrid)
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    EMAIL_FROM_NAME: str = "SheSafe Emergency Alert"
    EMAIL_FROM_ADDRESS: str = ""
    RESEND_API_KEY: str = ""
    SENDGRID_API_KEY: str = ""

    # Retention & Safety Limits
    RETENTION_DAYS: int = 30
    TRACKING_EXPIRY_HOURS: int = 6
    MAX_AUDIO_FILE_MB: int = 5
    MAX_EVENT_AUDIO_MB: int = 50
    MAX_REQUEST_BODY_MB: int = 10
    EMAIL_RATE_LIMIT_PER_HOUR: int = 20

    # Optional Sentry
    SENTRY_DSN: str = ""

    # Paths
    UPLOADS_DIR: str = "uploads"

    @property
    def cors_origin_list(self) -> List[str]:
        raw = self.CORS_ORIGINS.strip()
        if not raw or raw == "*":
            return ["*"]
        return [origin.strip() for origin in raw.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
