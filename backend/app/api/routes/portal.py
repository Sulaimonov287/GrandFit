"""Personal cabinets: athlete, parent, notifications."""

from datetime import date, datetime, timedelta

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select, update

from app.api.access import athlete_ids_for_user
from app.api.deps import DB, CurrentUser, MemberCtx
from app.core.enums import COUNTED_ATTENDANCE, SessionStatus, SubscriptionStatus
from app.models import Athlete, Attendance, Booking, GroupMember, Notification, Subscription, TrainingSession
from app.schemas.billing import SubscriptionRead
from app.schemas.common import Schema
from app.schemas.people import AthleteRead
from app.schemas.training import SessionRead

router = APIRouter(prefix="/me", tags=["Personal cabinet"])


class NotificationRead(Schema):
    id: int
    kind: str
    title: str
    body: str | None = None
    is_read: bool
    athlete_id: int | None = None
    created_at: datetime


def _athlete_overview(db: DB, athlete: Athlete) -> dict:
    today = date.today()
    subs = db.scalars(
        select(Subscription)
        .where(
            Subscription.athlete_id == athlete.id,
            Subscription.status.in_([SubscriptionStatus.active, SubscriptionStatus.frozen]),
        )
        .order_by(Subscription.end_date)
    ).all()
    group_ids = select(GroupMember.group_id).where(GroupMember.athlete_id == athlete.id)
    booked = select(Booking.session_id).where(Booking.athlete_id == athlete.id)
    upcoming = db.scalars(
        select(TrainingSession)
        .where(
            TrainingSession.club_id == athlete.club_id,
            TrainingSession.status == SessionStatus.scheduled,
            TrainingSession.start_at >= datetime.now() - timedelta(hours=1),
            TrainingSession.group_id.in_(group_ids) | TrainingSession.id.in_(booked),
        )
        .order_by(TrainingSession.start_at)
        .limit(10)
    ).all()
    month_start = datetime.combine(today.replace(day=1), datetime.min.time())
    visits_month = db.scalar(
        select(func.count(Attendance.id)).where(
            Attendance.athlete_id == athlete.id,
            Attendance.status.in_(list(COUNTED_ATTENDANCE)),
            Attendance.checked_at >= month_start,
        )
    )
    visits_total = db.scalar(
        select(func.count(Attendance.id)).where(
            Attendance.athlete_id == athlete.id, Attendance.status.in_(list(COUNTED_ATTENDANCE))
        )
    )
    debt = sum(float(s.debt) for s in subs)
    return {
        "athlete": AthleteRead.model_validate(athlete),
        "subscriptions": [SubscriptionRead.model_validate(s) for s in subs],
        "upcoming_sessions": [SessionRead.model_validate(s) for s in upcoming],
        "visits_this_month": visits_month or 0,
        "visits_total": visits_total or 0,
        "debt": debt,
    }


@router.get("/athletes", summary="Мои профили спортсменов (свой или детей)")
def my_athletes(ctx: MemberCtx, db: DB):
    ids = athlete_ids_for_user(db, ctx)
    if ids is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Доступно только для спортсменов и родителей")
    athletes = db.scalars(select(Athlete).where(Athlete.id.in_(ids)).order_by(Athlete.full_name)).all()
    return [_athlete_overview(db, a) for a in athletes]


@router.get("/notifications", response_model=list[NotificationRead])
def my_notifications(user: CurrentUser, db: DB, unread_only: bool = False):
    stmt = select(Notification).where(Notification.user_id == user.id)
    if unread_only:
        stmt = stmt.where(Notification.is_read.is_(False))
    return db.scalars(stmt.order_by(Notification.created_at.desc()).limit(100)).all()


@router.post("/notifications/read-all", status_code=204)
def read_all(user: CurrentUser, db: DB):
    db.execute(update(Notification).where(Notification.user_id == user.id).values(is_read=True))
    db.commit()


@router.post("/notifications/{notification_id}/read", status_code=204)
def read_one(notification_id: int, user: CurrentUser, db: DB):
    db.execute(
        update(Notification)
        .where(Notification.id == notification_id, Notification.user_id == user.id)
        .values(is_read=True)
    )
    db.commit()
