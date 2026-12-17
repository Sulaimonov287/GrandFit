import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager

from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

import app.models  # noqa: F401  (register all tables)
from app.api.router import api_router
from app.core.config import settings
from app.core.database import SessionLocal, engine, init_schema
from app.services import monitor
from app.services.backup import migrate_from_sqlite
from app.services.realtime import bind_loop
from app.services.jobs import periodic_jobs, periodic_reminders
from app.services.home import get_home_club
from app.services.metric_presets import ensure_presets

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
monitor.install()  # server errors -> journal in «Система» + alert to super admins


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Learning version: create tables automatically. Production: use Alembic migrations.
    bind_loop(asyncio.get_running_loop())  # lets sync code push live events to open tabs
    added = init_schema()
    if added:
        logging.getLogger("grandfit").info("schema: added columns %s", ", ".join(added))
    if settings.MIGRATE_FROM_SQLITE:  # one-time move of an old SQLite file into an empty PostgreSQL
        migrate_from_sqlite(settings.MIGRATE_FROM_SQLITE)
    with SessionLocal() as db:
        ensure_presets(db)
        get_home_club(db)  # created up front so no real club can take its slug
        db.commit()
    tasks = [asyncio.create_task(periodic_jobs()), asyncio.create_task(periodic_reminders())]
    yield
    for task in tasks:
        task.cancel()
    for task in tasks:
        with contextlib.suppress(asyncio.CancelledError):
            await task


app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="GrandFit — универсальная SaaS-платформа для управления спортивными клубами.",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):  # pragma: no cover
    logging.getLogger("grandfit").error("Unhandled error: %s", exc, exc_info=exc, extra={"journaled": True})
    await asyncio.to_thread(monitor.record_exception, f"{request.method} {request.url.path}", exc)
    return JSONResponse(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, content={"detail": "Внутренняя ошибка сервера"})


@app.get("/health", tags=["System"])
def health():
    """Used by Coolify and the uptime check: also verifies the database answers."""
    try:
        with engine.connect() as conn:
            conn.exec_driver_sql("SELECT 1")
    except Exception:
        return JSONResponse(status_code=503, content={"status": "error", "database": "unavailable"})
    return {"status": "ok", "version": settings.VERSION, "database": engine.dialect.name}


app.include_router(api_router, prefix=settings.API_PREFIX)

# user-uploaded photos (marketplace). Only images re-encoded by the server end up here.
UPLOAD_ROOT = Path(settings.UPLOAD_DIR).resolve()
UPLOAD_ROOT.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOAD_ROOT), name="uploads")


# ---------------------------------------------------------------- frontend (SPA)
# After `npm run build` the React app is served from the same origin: http://127.0.0.1:8000
FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"

@app.get("/download/android", include_in_schema=False)
def download_android():
    """Stable link for the site's «Скачать для Android» button: the latest APK release."""
    return RedirectResponse(settings.ANDROID_APK_URL, status_code=302)


if FRONTEND_DIST.is_dir():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        if full_path.startswith(("api/", "docs", "redoc", "openapi.json")):
            raise HTTPException(status.HTTP_404_NOT_FOUND)
        file = (FRONTEND_DIST / full_path).resolve()
        if full_path and file.is_file() and FRONTEND_DIST in file.parents:
            # installable app (PWA): the service worker and manifest must always be fresh
            if file.name in ("sw.js", "manifest.webmanifest"):
                media = "application/manifest+json" if file.suffix == ".webmanifest" else "text/javascript"
                return FileResponse(file, media_type=media, headers={"Cache-Control": "no-cache"})
            return FileResponse(file)
        # client-side routing. index.html must never be cached: it points to hashed
        # bundles, and a stale copy referencing deleted files renders a blank page.
        return FileResponse(FRONTEND_DIST / "index.html", headers={"Cache-Control": "no-cache, no-store, must-revalidate"})
