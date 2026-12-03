import asyncio
from contextlib import asynccontextmanager
import logging
import os
from pathlib import Path
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
import sentry_sdk
from app.config import get_settings
from app.db import db_manager
from app.logging_config import configure_logging
from app.routes import auth, contacts, nearby, profile, sos, system, timers, tracking
from app.security import RequestSizeLimitMiddleware, SecurityHeadersMiddleware
from app.services.background_tasks import background_worker_loop

configure_logging()
logger = logging.getLogger("shesafe.main")


def _scrub_sentry_event(event: dict, hint: dict) -> dict:
    """Strip personal data from Sentry payloads before sending."""
    event.pop("user", None)
    request_data = event.get("request")
    if isinstance(request_data, dict):
        request_data.pop("data", None)
        request_data.pop("cookies", None)
        headers = request_data.get("headers")
        if isinstance(headers, dict):
            headers.pop("authorization", None)
            headers.pop("Authorization", None)
    return event


def _init_sentry() -> None:
    settings = get_settings()
    if settings.SENTRY_DSN:
        sentry_sdk.init(
            dsn=settings.SENTRY_DSN,
            environment=settings.ENVIRONMENT,
            traces_sample_rate=0.1,
            send_default_pii=False,
            before_send=_scrub_sentry_event,
        )
        logger.info("Sentry error reporting initialized with PII scrubbing.")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    os.makedirs(settings.UPLOADS_DIR, exist_ok=True)
    _init_sentry()
    try:
        await db_manager.connect()
    except Exception as exc:
        logger.error(f"Initial MongoDB connection warning (will retry on requests): {type(exc).__name__}")

    stop_event = asyncio.Event()
    worker_task = asyncio.create_task(background_worker_loop(stop_event))
    try:
        yield
    finally:
        stop_event.set()
        worker_task.cancel()
        try:
            await worker_task
        except asyncio.CancelledError:
            pass
        await db_manager.close()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="SheSafe API",
        description="Backend API for the SheSafe Women Safety Mobile App",
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(RequestSizeLimitMiddleware)

    app.include_router(system.router)
    app.include_router(auth.router)
    app.include_router(profile.router)
    app.include_router(contacts.router)
    app.include_router(sos.router)
    app.include_router(timers.router)
    app.include_router(nearby.router)
    app.include_router(tracking.router)

    web_dir = Path(__file__).resolve().parent / "web"
    if web_dir.exists():
        app.mount("/static", StaticFiles(directory=str(web_dir)), name="static")

        @app.get("/", include_in_schema=False)
        async def serve_web_app() -> FileResponse:
            return FileResponse(str(web_dir / "index.html"))

    return app


app = create_app()
