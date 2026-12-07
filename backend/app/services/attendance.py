"""Attendance: marking, QR check-in and automatic write-off from subscriptions."""

from datetime import date, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.enums import COUNTED_ATTENDANCE, AttendanceStatus, CheckInMethod, SessionStatus, SubscriptionStatus
from app.models import Athlete, Attendance, GroupMember, Subscription, TrainingSession, User
from app.models.base import now_local
from app.services.notifications import notify
from app.services.subscriptions import find_usable, is_usable_on


def _write_off(db: Session, att: Attendance, athlete_id: int, day: date, direction_id: int | None) -> str | None:
    sub = find_usable(db, athlete_id, day, direction_id)
    if sub is None:
        return "Нет действующего абонемента — посещение не списано"
    if sub.visits_left is not None:
        sub.visits_left -= 1
        if sub.visits_left <= 0 and not sub.auto_renew:
            sub.status = SubscriptionStatus.expired
    att.subscription_id = sub.id
    return None


def return_visit(db: Session, att: Attendance) -> None:
    if att.subscription_id is None:
        return
    sub = db.get(Subscription, att.subscription_id)
    if sub is not None and sub.visits_left is not None:
        sub.visits_left += 1
        if sub.status == SubscriptionStatus.expired and is_usable_on(sub, date.today()):
            sub.status = SubscriptionStatus.active
    att.subscription_id = None


def mark(
    db: Session,
    *,
    club_id: int,
    athlete: Athlete,
    session: TrainingSession | None,
    status: AttendanceStatus,
    method: CheckInMethod = CheckInMethod.manual,
    user: User | None = None,
    note: str | None = None,
) -> tuple[Attendance, str | None]:
    """Idempotent mark. Changing present->absent returns the visit back to the subscription."""
    att: Attendance | None = None
    if session is not None:
        att = db.scalar(
            select(Attendance).where(Attendance.session_id == session.id, Attendance.athlete_id == athlete.id)
        )
    was_counted = att is not None and att.status in COUNTED_ATTENDANCE
    if att is None:
        att = Attendance(club_id=club_id, session_id=session.id if session else None, athlete_id=athlete.id)
        att.athlete = athlete
        db.add(att)

    att.status = status
    att.method = method
    att.note = note
    att.marked_by_id = user.id if user else None
    att.checked_at = now_local()

    warning = None
    now_counted = status in COUNTED_ATTENDANCE
    day = session.start_at.date() if session else date.today()
    if now_counted and not was_counted:
        warning = _write_off(db, att, athlete.id, day, session.direction_id if session else None)
    elif was_counted and not now_counted:
        return_visit(db, att)

    if status == AttendanceStatus.absent and not was_counted:
        notify(
            db,
            club_id=club_id,
            athlete=athlete,
            kind="absence",
            title="Пропуск тренировки",
            body=f"{athlete.full_name} отсутствовал(а) на занятии «{session.title if session else ''}» {day:%d.%m.%Y}",
        )

    if session is not None and session.status == SessionStatus.scheduled and session.start_at <= now_local():
        session.status = SessionStatus.done
    db.flush()
    return att, warning


def find_session_for_checkin(db: Session, club_id: int, athlete_id: int) -> TrainingSession | None:
    """Closest session today for one of the athlete's groups (from 60 min before start until its end)."""
    now = now_local()
    group_ids = select(GroupMember.group_id).where(GroupMember.athlete_id == athlete_id)
    return db.scalars(
        select(TrainingSession)
        .where(
            TrainingSession.club_id == club_id,
            TrainingSession.group_id.in_(group_ids),
            TrainingSession.status != SessionStatus.cancelled,
            TrainingSession.start_at <= now + timedelta(minutes=60),
            TrainingSession.end_at >= now,
        )
        .order_by(TrainingSession.start_at)
    ).first()


def already_checked_in_today(db: Session, athlete_id: int) -> bool:
    start = datetime.combine(date.today(), datetime.min.time())
    return (
        db.scalar(
            select(func.count(Attendance.id)).where(
                Attendance.athlete_id == athlete_id,
                Attendance.session_id.is_(None),
                Attendance.checked_at >= start,
            )
        )
        > 0
    )
