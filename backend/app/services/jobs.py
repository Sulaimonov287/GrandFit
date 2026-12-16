"""
Periodic background jobs.

They run inside the API process (asyncio tasks started in lifespan):
- every SCHEDULER_INTERVAL_SECONDS: subscriptions, expiring reminders, stale checkouts, daily backup;
- every REMINDER_INTERVAL_SECONDS: "training in 1 hour" reminders.
"""

import asyncio
import logging
from collections import defaultdict
from datetime import timedelta

from sqlalchemy import select

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.enums import SessionStatus
from app.models import Athlete, Booking, Group, GroupMember, Hall, SessionReminder, TrainingSession
from app.models.base import now_local
from app.services import backup
from app.services.notifications import notify
from app.services.payments.service import expire_stale
from app.services.subscriptions import notify_expiring, process_auto_renew, refresh_statuses

log = logging.getLogger("grandfit.jobs")

REMIND_BEFORE = timedelta(minutes=60)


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
    run_daily_backup()


def run_daily_backup() -> None:
    try:
        if backup.daily_backup_due():
            backup.create_backup()
            removed = backup.prune()
            log.info("daily backup done, %d old archives removed", removed)
    except Exception:
        log.exception("daily backup failed")


def _session_audience(db, session: TrainingSession) -> dict[int, list[str]]:
    """user id -> first names of the athletes this user is reminded about (self or children)."""
    athlete_ids: set[int] = set(db.scalars(select(Booking.athlete_id).where(Booking.session_id == session.id)).all())
    if session.group_id:
        athlete_ids.update(db.scalars(select(GroupMember.athlete_id).where(GroupMember.group_id == session.group_id)).all())
    out: dict[int, list[str]] = defaultdict(list)
    for athlete in db.scalars(select(Athlete).where(Athlete.id.in_(athlete_ids))).unique():
        first = (athlete.full_name or "").split(" ")[0]
        if athlete.user_id:
            out[athlete.user_id].append("")  # the athlete themself
        for parent in athlete.parents:
            out[parent.id].append(first)
    return out


def send_session_reminders(db) -> int:
    now = now_local()
    sessions = db.scalars(
        select(TrainingSession).where(
            TrainingSession.status == SessionStatus.scheduled,
            TrainingSession.start_at > now,
            TrainingSession.start_at <= now + REMIND_BEFORE,
        )
    ).all()
    sent = 0
    for s in sessions:
        audience = _session_audience(db, s)
        if not audience:
            continue
        done = set(db.scalars(select(SessionReminder.user_id).where(SessionReminder.session_id == s.id)).all())
        minutes = max(1, round((s.start_at - now).total_seconds() / 60))
        hall = db.get(Hall, s.hall_id).name if s.hall_id else None
        group = db.get(Group, s.group_id).name if s.group_id else None
        where = f" · {hall}" if hall else ""
        for uid, names in audience.items():
            if uid in done:
                continue
            kids = [n for n in names if n]
            who = "" if "" in names or not kids else f" у {', '.join(kids)}"
            notify(
                db,
                club_id=s.club_id,
                title=f"Тренировка{who} через {minutes} мин",
                body=f"{s.title or group or 'Занятие'} в {s.start_at:%H:%M}{where}",
                kind="session_reminder",
                user_ids=[uid],
                email=False,
            )
            db.add(SessionReminder(session_id=s.id, user_id=uid))
            sent += 1
    db.commit()
    return sent


def run_reminders() -> None:
    with SessionLocal() as db:
        try:
            n = send_session_reminders(db)
            if n:
                log.info("session reminders sent: %d", n)
        except Exception:
            db.rollback()
            log.exception("session reminders failed")


async def periodic_jobs() -> None:
    while True:
        await asyncio.to_thread(run_jobs)
        await asyncio.sleep(settings.SCHEDULER_INTERVAL_SECONDS)


async def periodic_reminders() -> None:
    if settings.REMINDER_INTERVAL_SECONDS <= 0:
        return
    while True:
        await asyncio.to_thread(run_reminders)
        await asyncio.sleep(settings.REMINDER_INTERVAL_SECONDS)
