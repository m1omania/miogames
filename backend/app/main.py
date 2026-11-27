from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes_auth import router as auth_router
from app.api.routes_credits import router as credits_router
from app.api.routes_miogames import router as miogames_router
from app.api.routes_notifications import router as notifications_router
from app.api.routes_solar import router as solar_router
from app.api.routes_telegram import router as telegram_router
from app.api.routes_users import router as users_router
from app.config import get_settings
from app.database import init_db
from app.runtime import start_background_services, stop_background_services
from app.services.miogames_partner_service import partner_logos_dir

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    await start_background_services()
    try:
        yield
    finally:
        await stop_background_services()


app = FastAPI(
    title="Miogames API",
    description="MioGames — игровые турниры",
    version="0.1.0",
    lifespan=lifespan,
)

settings = get_settings()
cors_origins = settings.cors_origins_list
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=cors_origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(users_router)
app.include_router(credits_router)
app.include_router(solar_router)
app.include_router(notifications_router)
app.include_router(telegram_router)
app.include_router(miogames_router)


@app.get("/api/health")
def health():
    return {"status": "ok"}


if STATIC_DIR.is_dir():
    assets_dir = STATIC_DIR / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

_partner_logos = partner_logos_dir()
app.mount(
    "/media/partner-logos",
    StaticFiles(directory=_partner_logos),
    name="partner_logos",
)

from app.services.telegram_avatar_service import avatars_dir  # noqa: E402

_avatars = avatars_dir()
app.mount(
    "/media/avatars",
    StaticFiles(directory=_avatars),
    name="user_avatars",
)


@app.api_route("/{full_path:path}", methods=["GET", "HEAD"])
async def spa_fallback(full_path: str):
    if STATIC_DIR.is_dir():
        static_root = STATIC_DIR.resolve()
        candidate = (static_root / full_path).resolve()
        if not candidate.is_relative_to(static_root):
            raise HTTPException(status_code=404, detail="Not found")
        if full_path and candidate.is_file():
            suffix = candidate.suffix.lower()
            media = {
                ".webp": "image/webp",
                ".png": "image/png",
                ".jpg": "image/jpeg",
                ".jpeg": "image/jpeg",
                ".svg": "image/svg+xml",
                ".gif": "image/gif",
                ".ico": "image/x-icon",
                ".js": "text/javascript",
                ".css": "text/css",
                ".json": "application/json",
                ".woff2": "font/woff2",
                ".woff": "font/woff",
            }.get(suffix)
            return FileResponse(candidate, media_type=media) if media else FileResponse(candidate)
        index = STATIC_DIR / "index.html"
        if index.is_file():
            return FileResponse(
                index,
                headers={
                    "Cache-Control": "no-cache, no-store, must-revalidate",
                    "Pragma": "no-cache",
                },
            )

    return HTMLResponse(
        content="<!doctype html><title>MioGames</title><p>MioGames</p>",
        status_code=404,
    )
