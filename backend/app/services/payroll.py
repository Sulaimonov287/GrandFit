"""Coach salary calculation."""

from datetime import date, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.enums import COUNTED_ATTENDANCE, SalaryScheme, SessionStatus
from app.models import Attendance, Coach, TrainingSession
from app.models.base import now_local


def compute_payroll(db: Session, club_id: int, date_from: date, date_to: date) -> list[dict]:
    start = datetime.combine(date_from, datetime.min.time())
    end = min(datetime.combine(date_to + timedelta(days=1), datetime.min.time()), now_local())

    sessions_q = (
        select(TrainingSession.coach_id, func.count(TrainingSession.id))
        .where(
            TrainingSession.club_id == club_id,
            TrainingSession.status != SessionStatus.cancelled,
            TrainingSession.start_at >= start,
            TrainingSession.end_at <= end,
        )
        .group_by(TrainingSession.coach_id)
    )
    sessions_by_coach = dict(db.execute(sessions_q).all())

    visits_q = (
        select(TrainingSession.coach_id, func.count(Attendance.id))
        .join(TrainingSession, Attendance.session_id == TrainingSession.id)
        .where(
            TrainingSession.club_id == club_id,
            TrainingSession.start_at >= start,
            TrainingSession.end_at <= end,
            Attendance.status.in_(list(COUNTED_ATTENDANCE)),
        )
        .group_by(TrainingSession.coach_id)
    )
    visits_by_coach = dict(db.execute(visits_q).all())

    rows = []
    coaches = db.scalars(select(Coach).where(Coach.club_id == club_id).order_by(Coach.full_name)).all()
    for coach in coaches:
        sessions = sessions_by_coach.get(coach.id, 0)
        visits = visits_by_coach.get(coach.id, 0)
        rate = Decimal(coach.salary_rate)
        if coach.salary_scheme == SalaryScheme.fixed:
            amount = rate
        elif coach.salary_scheme == SalaryScheme.per_session:
            amount = rate * sessions
        else:
            amount = rate * visits
        rows.append(
            {
                "coach_id": coach.id,
                "coach_name": coach.full_name,
                "scheme": coach.salary_scheme.value,
                "rate": float(rate),
                "sessions": sessions,
                "visits": visits,
                "amount": float(amount),
            }
        )
    return rows
