"""Schedule rules: hall / coach conflict detection and recurring session generation."""

from datetime import datetime, timedelta

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.enums import SessionStatus
from app.models import Group, TrainingSession


def find_conflicts(
    db: Session,
    *,
    club_id: int,
    start_at: datetime,
    end_at: datetime,
    hall_id: int | None,
    coach_id: int | None,
    exclude_id: int | None = None,
) -> list[dict]:
    """Two sessions overlap when A.start < B.end AND A.end > B.start."""
    resource_filters = []
    if hall_id is not None:
        resource_filters.append(TrainingSession.hall_id == hall_id)
    if coach_id is not None:
        resource_filters.append(TrainingSession.coach_id == coach_id)
    if not resource_filters:
        return []

    stmt = select(TrainingSession).where(
        TrainingSession.club_id == club_id,
        TrainingSession.status != SessionStatus.cancelled,
        TrainingSession.start_at < end_at,
        TrainingSession.end_at > start_at,
        or_(*resource_filters),
    )
    if exclude_id is not None:
        stmt = stmt.where(TrainingSession.id != exclude_id)

    conflicts = []
    for s in db.scalars(stmt):
        reasons = []
        if hall_id is not None and s.hall_id == hall_id:
            reasons.append("зал занят")
        if coach_id is not None and s.coach_id == coach_id:
            reasons.append("тренер занят")
        conflicts.append(
            {
                "session_id": s.id,
                "title": s.title,
                "start_at": s.start_at.isoformat(),
                "end_at": s.end_at.isoformat(),
                "reason": ", ".join(reasons),
            }
        )
    return conflicts


WEEKDAY_NAMES = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]


def weekly_slots(db: Session, group_id: int, horizon_days: int = 28) -> list[dict]:
    """Recurring weekly pattern of a group derived from its upcoming sessions."""
    now = datetime.now()
    sessions = db.scalars(
        select(TrainingSession)
        .where(
            TrainingSession.group_id == group_id,
            TrainingSession.status != SessionStatus.cancelled,
            TrainingSession.start_at >= now - timedelta(days=7),
            TrainingSession.start_at < now + timedelta(days=horizon_days),
        )
        .order_by(TrainingSession.start_at)
    ).all()
    seen: dict[tuple, dict] = {}
    for s in sessions:
        key = (s.start_at.weekday(), s.start_at.strftime("%H:%M"), s.end_at.strftime("%H:%M"))
        seen.setdefault(
            key,
            {"weekday": key[0], "day": WEEKDAY_NAMES[key[0]], "start": key[1], "end": key[2], "hall_id": s.hall_id},
        )
    return sorted(seen.values(), key=lambda x: (x["weekday"], x["start"]))


def slots_summary(slots: list[dict]) -> str:
    return ", ".join(f"{s['day']} {s['start']}–{s['end']}" for s in slots) or "расписание скоро появится"


def generate_recurring(
    db: Session,
    *,
    club_id: int,
    group: Group,
    title: str | None,
    hall_id: int | None,
    coach_id: int | None,
    weekdays: list[int],
    start_time,
    end_time,
    date_from,
    date_to,
) -> tuple[int, list[dict]]:
    created, skipped = 0, []
    day = date_from
    hall_id = hall_id if hall_id is not None else group.hall_id
    coach_id = coach_id if coach_id is not None else group.coach_id
    while day <= date_to:
        if day.weekday() in weekdays:
            start_at = datetime.combine(day, start_time)
            end_at = datetime.combine(day, end_time)
            conflicts = find_conflicts(
                db, club_id=club_id, start_at=start_at, end_at=end_at, hall_id=hall_id, coach_id=coach_id
            )
            if conflicts:
                skipped.append({"date": day.isoformat(), "conflicts": conflicts})
            else:
                db.add(
                    TrainingSession(
                        club_id=club_id,
                        group_id=group.id,
                        direction_id=group.direction_id,
                        coach_id=coach_id,
                        hall_id=hall_id,
                        title=title or group.name,
                        start_at=start_at,
                        end_at=end_at,
                        capacity=group.capacity,
                    )
                )
                db.flush()  # so the next iteration sees this session in conflict checks
                created += 1
        day += timedelta(days=1)
    return created, skipped


def notify_group_join(db: Session, group: Group, athlete) -> None:
    """Tell the athlete (and parents) their new training days and hours."""
    from app.models import Coach
    from app.services.notifications import notify

    coach = db.get(Coach, group.coach_id) if group.coach_id else None
    notify(
        db,
        club_id=group.club_id,
        athlete=athlete,
        kind="group_joined",
        title=f"Вы в группе «{group.name}»",
        body=f"Тренировки: {slots_summary(weekly_slots(db, group.id))}" + (f". Тренер: {coach.full_name}" if coach else ""),
    )
