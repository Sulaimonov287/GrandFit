"""
Periodic background jobs.

For the learning version they run inside the API process (asyncio task in lifespan).
In production move `run_jobs` into a Celery beat schedule backed by Redis.
"""

import asyncio
import logging

from app.core.config import settings
from app.core.database import SessionLocal
from app.services.payments.service import expire_stale
from app.services.subscriptions import notify_expiring, process_auto_renew, refresh_statuses

log = logging.getLogger("grandfit.jobs")


def run_jobs() -> None:
    with SessionLocal() as db:
        try:
            renewed = process_auto_renew(db)
            refresh_statuses(db)
            notified = notify_expiring(db)
            expired = expire_stale(db)
            db.commit()
            log.info("jobs: auto-renewed=%d, expiry notifications=%d, expired checkouts=%d", renewed, notified, expired)
        except Exception:
            db.rollback()
            log.exception("background jobs failed")


async def periodic_jobs() -> None:
    while True:
        await asyncio.to_thread(run_jobs)
        await asyncio.sleep(settings.SCHEDULER_INTERVAL_SECONDS)
