from datetime import date, datetime, timedelta

from fastapi import APIRouter
from sqlalchemy import func, select

from app.api.deps import DB, StaffCtx
from app.core.enums import COUNTED_ATTENDANCE, AthleteStatus, LeadStatus, PaymentKind, SessionStatus, SubscriptionStatus
from app.models import (
    Athlete,
    Attendance,
    Coach,
    Expense,
    Group,
    GroupMember,
    Lead,
    Payment,
    SportDirection,
    Subscription,
    TrainingSession,
)
from app.schemas.billing import SubscriptionRead
from app.schemas.training import SessionRead
from app.services.subscriptions import refresh_statuses

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


def _dt(d: date) -> datetime:
    return datetime.combine(d, datetime.min.time())


@router.get("")
def dashboard(ctx: StaffCtx, db: DB):
    cid = ctx.club_id
    today = date.today()
    month_start = today.replace(day=1)
    prev_month_start = (month_start - timedelta(days=1)).replace(day=1)
    refresh_statuses(db, cid)
    db.commit()

    def revenue(start: date, end: date) -> float:
        rows = db.execute(
            select(Payment.kind, func.coalesce(func.sum(Payment.amount), 0))
            .where(Payment.club_id == cid, Payment.paid_at >= _dt(start), Payment.paid_at < _dt(end))
            .group_by(Payment.kind)
        ).all()
        totals = {k: float(v) for k, v in rows}
        return totals.get(PaymentKind.income, 0) - totals.get(PaymentKind.refund, 0)

    revenue_month = revenue(month_start, today + timedelta(days=1))
    revenue_prev = revenue(prev_month_start, month_start)
    expenses_month = float(
        db.scalar(
            select(func.coalesce(func.sum(Expense.amount), 0)).where(
                Expense.club_id == cid, Expense.expense_date >= month_start
            )
        )
    )

    athletes_active = db.scalar(
        select(func.count(Athlete.id)).where(Athlete.club_id == cid, Athlete.status == AthleteStatus.active)
    )
    new_athletes = db.scalar(
        select(func.count(Athlete.id)).where(Athlete.club_id == cid, Athlete.created_at >= _dt(month_start))
    )
    active_subs = db.scalar(
        select(func.count(Subscription.id)).where(
            Subscription.club_id == cid, Subscription.status == SubscriptionStatus.active
        )
    )
    debt = float(
        db.scalar(
            select(func.coalesce(func.sum(Subscription.price - Subscription.paid_amount), 0)).where(
                Subscription.club_id == cid,
                Subscription.status != SubscriptionStatus.cancelled,
                Subscription.price > Subscription.paid_amount,
            )
        )
    )

    # attendance for the last 14 days
    start14 = today - timedelta(days=13)
    att_rows = db.execute(
        select(func.date(Attendance.checked_at), func.count(Attendance.id))
        .where(
            Attendance.club_id == cid,
            Attendance.checked_at >= _dt(start14),
            Attendance.status.in_(list(COUNTED_ATTENDANCE)),
        )
        .group_by(func.date(Attendance.checked_at))
    ).all()
    att_map = {str(d): c for d, c in att_rows}
    attendance_chart = [
        {"date": (start14 + timedelta(days=i)).isoformat(), "visits": att_map.get((start14 + timedelta(days=i)).isoformat(), 0)}
        for i in range(14)
    ]

    # distinct athletes per sport direction (through group membership)
    athletes_per_dir = dict(
        db.execute(
            select(Group.direction_id, func.count(func.distinct(GroupMember.athlete_id)))
            .join(GroupMember, GroupMember.group_id == Group.id)
            .where(Group.club_id == cid)
            .group_by(Group.direction_id)
        ).all()
    )
    directions = db.execute(
        select(SportDirection.id, SportDirection.name, SportDirection.color).where(SportDirection.club_id == cid)
    ).all()
    by_direction = [
        {"name": name, "color": color, "athletes": athletes_per_dir.get(did, 0)} for did, name, color in directions
    ]

    today_sessions = db.scalars(
        select(TrainingSession)
        .where(
            TrainingSession.club_id == cid,
            TrainingSession.start_at >= _dt(today),
            TrainingSession.start_at < _dt(today + timedelta(days=1)),
            TrainingSession.status != SessionStatus.cancelled,
        )
        .order_by(TrainingSession.start_at)
    ).all()
    expiring = db.scalars(
        select(Subscription)
        .where(
            Subscription.club_id == cid,
            Subscription.status == SubscriptionStatus.active,
            Subscription.end_date <= today + timedelta(days=7),
        )
        .order_by(Subscription.end_date)
        .limit(8)
    ).all()
    new_leads = db.scalar(
        select(func.count(Lead.id)).where(Lead.club_id == cid, Lead.status.in_([LeadStatus.new, LeadStatus.contacted]))
    )
    coaches = db.scalar(select(func.count(Coach.id)).where(Coach.club_id == cid, Coach.is_active.is_(True)))

    def delta(cur: float, prev: float) -> float | None:
        return round((cur - prev) / prev * 100, 1) if prev else None

    return {
        "kpi": {
            "athletes_active": athletes_active,
            "new_athletes_month": new_athletes,
            "active_subscriptions": active_subs,
            "revenue_month": revenue_month,
            "revenue_prev_month": revenue_prev,
            "revenue_delta": delta(revenue_month, revenue_prev),
            "expenses_month": expenses_month,
            "profit_month": revenue_month - expenses_month,
            "debt": debt,
            "new_leads": new_leads,
            "coaches": coaches,
            "sessions_today": len(today_sessions),
        },
        "attendance_chart": attendance_chart,
        "by_direction": by_direction,
        "today_sessions": [SessionRead.model_validate(s) for s in today_sessions],
        "expiring_subscriptions": [SubscriptionRead.model_validate(s) for s in expiring],
    }
