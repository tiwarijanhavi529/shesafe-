import logging
from typing import Any, Optional
import dns.resolver
from fastapi import HTTPException, status
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo import ASCENDING, DESCENDING
from pymongo.errors import ConfigurationError
from app.config import get_settings

logger = logging.getLogger("shesafe.db")


class DatabaseManager:
    """Manages async MongoDB connection lifecycle, health pings, and indexes."""

    def __init__(self) -> None:
        self.client: Optional[AsyncIOMotorClient] = None
        self.db: Optional[AsyncIOMotorDatabase] = None
        self._override_db: Optional[Any] = None

    def set_test_db(self, db: Any) -> None:
        """Allow unit tests to inject a mock/mongomock database."""
        self._override_db = db
        self.db = db

    async def connect(self) -> None:
        if self._override_db is not None:
            self.db = self._override_db
            await self.ensure_indexes()
            return
        settings = get_settings()
        try:
            self.client = AsyncIOMotorClient(
                settings.MONGO_URL,
                tz_aware=True,
                serverSelectionTimeoutMS=8000,
                connectTimeoutMS=8000,
                retryWrites=True,
                maxPoolSize=100,
            )
            self.db = self.client[settings.DB_NAME]
            await self.ping()
        except ConfigurationError:
            if settings.MONGO_URL.startswith("mongodb+srv://"):
                logger.warning("System DNS SRV lookup failed; retrying with public DNS fallback.")
                resolver = dns.resolver.Resolver(configure=False)
                resolver.nameservers = ["8.8.8.8", "1.1.1.1"]
                dns.resolver.default_resolver = resolver
                if self.client is not None:
                    self.client.close()
                self.client = AsyncIOMotorClient(
                    settings.MONGO_URL,
                    tz_aware=True,
                    serverSelectionTimeoutMS=8000,
                    connectTimeoutMS=8000,
                    retryWrites=True,
                    maxPoolSize=100,
                )
                self.db = self.client[settings.DB_NAME]
                await self.ping()
            else:
                raise
        await self.ensure_indexes()
        logger.info("Connected to MongoDB and ensured indexes.")

    async def close(self) -> None:
        if self.client is not None and self._override_db is None:
            self.client.close()
            self.client = None
            self.db = None
            logger.info("Closed MongoDB connection.")

    async def ping(self) -> bool:
        if self._override_db is not None:
            return True
        if self.db is None:
            return False
        await self.db.command("ping")
        return True

    async def ensure_connected(self) -> AsyncIOMotorDatabase:
        if self._override_db is not None:
            return self._override_db
        if self.db is None:
            await self.connect()
        try:
            await self.ping()
        except Exception:
            logger.warning("MongoDB ping failed; attempting reconnect.")
            await self.close()
            await self.connect()
        assert self.db is not None
        return self.db

    async def ensure_indexes(self) -> None:
        db = self.db
        if db is None:
            return
        try:
            await db.users.create_index([("phone", ASCENDING)], unique=True)
            await db.users.create_index([("user_id", ASCENDING)], unique=True)
            await db.contacts.create_index([("user_id", ASCENDING)])
            await db.sos_events.create_index([("event_id", ASCENDING)], unique=True)
            await db.sos_events.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
            await db.sos_events.create_index([("active", ASCENDING), ("last_location_at", ASCENDING)])
            await db.timers.create_index([("timer_id", ASCENDING)], unique=True)
            await db.timers.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
            await db.timers.create_index([("status", ASCENDING), ("end_time", ASCENDING)])
            await db.otps.create_index([("phone", ASCENDING)])
            await db.otps.create_index([("expires_at", ASCENDING)], expireAfterSeconds=0)
        except Exception as exc:
            logger.warning(f"Index creation warning: {exc}")


db_manager = DatabaseManager()


async def get_db() -> Any:
    try:
        return await db_manager.ensure_connected()
    except Exception as exc:
        logger.error(f"Database connection unavailable: {type(exc).__name__}")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database temporarily unavailable. Please try again shortly.",
        )
