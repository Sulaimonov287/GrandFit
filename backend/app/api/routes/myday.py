"""Athlete personal planner: one endpoint aggregates everything planned for a day."""

from datetime import date, datetime, timedelta

from fastapi import APIRouter, Query
from sqlalchemy import select

from app.api.access import resolve_athlete
from app.api.deps import DB, MemberCtx, get_owned
from app.core.enums import SessionStatus
from app.models import (
    Booking,
    Coach,
    DailyLog,
    Group,
    GroupMember,
    Hall,
    NutritionPlan,
    PersonalEvent,
    SportDirection,
    TrainingPlan,
    TrainingSession,
)
from app.schemas.plans import (
    DailyLogIn,
    DailyLogRead,
    NutritionPlanRead,
    PersonalEventCreate,
    PersonalEventRead,
    PersonalEventUpdate,
)
from app.services.schedule import weekly_slots

router = APIRouter(prefix="/me", tags=["My day"])


def _day_bounds(d: date) -> tuple[datetime, datetime]:
    start = datetime.combine(d, datetime.min.time())
    return start, start + timedelta(days=1)


def _athlete_sessions(db: DB, athlete_id: int, club_id: int, start: datetime, end: datetime) -> list[dict]:
    group_ids = select(GroupMember.group_id).where(GroupMember.athlete_id == athlete_id)
    booked = select(Booking.session_id).where(Booking.athlete_id == athlete_id)
    rows = db.scalars(
        select(TrainingSession)
        .where(
            TrainingSession.club_id == club_id,
            TrainingSession.status != SessionStatus.cancelled,
            TrainingSession.start_at >= start,
            TrainingSession.start_at < end,
            TrainingSession.group_id.in_(group_ids) | TrainingSession.id.in_(booked),
        )
        .order_by(TrainingSession.start_at)
    ).all()
    coaches = {c.id: c for c in db.scalars(select(Coach).where(Coach.id.in_({s.coach_id for s in rows if s.coach_id})))}
    halls = {h.id: h.name for h in db.scalars(select(Hall).where(Hall.id.in_({s.hall_id for s in rows if s.hall_id})))}
    dirs = {d.id: d for d in db.scalars(select(SportDirection).where(SportDirection.id.in_({s.direction_id for s in rows if s.direction_id})))}
    return [
        {
            "id": s.id,
            "title": s.title,
            "start_at": s.start_at,
            "end_at": s.end_at,
            "status": s.status,
            "coach": coaches[s.coach_id].full_name if s.coach_id in coaches else None,
            "coach_user_id": coaches[s.coach_id].user_id if s.coach_id in coaches else None,
            "hall": halls.get(s.hall_id),
            "color": dirs[s.direction_id].color if s.direction_id in dirs else "#6366f1",
            "direction": dirs[s.direction_id].name if s.direction_id in dirs else None,
        }
        for s in rows
    ]


def _active_on(plan, d: date) -> bool:
    start, end = getattr(plan, "start_date", None), getattr(plan, "end_date", None)
    return plan.is_active and (start is None or start <= d) and (end is None or end >= d)


@router.get("/day", summary="Всё, что запланировано у спортсмена на день")
def my_day(ctx: MemberCtx, db: DB, day: date = Query(default_factory=date.today), athlete_id: int | None = None):
    athlete = resolve_athlete(db, ctx, athlete_id)
    start, end = _day_bounds(day)

    events = db.scalars(
        select(PersonalEvent)
        .where(PersonalEvent.athlete_id == athlete.id, PersonalEvent.start_at >= start, PersonalEvent.start_at < end)
        .order_by(PersonalEvent.start_at)
    ).all()

    workouts = []
    for plan in db.scalars(select(TrainingPlan).where(TrainingPlan.athlete_id == athlete.id).order_by(TrainingPlan.id)):
        if not _active_on(plan, day):
            continue
        for d in plan.days:
            if d.get("weekday") == day.weekday():
                workouts.append({"plan_id": plan.id, "plan_title": plan.title, "day": d})

    nutrition = [
        NutritionPlanRead.model_validate(p)
        for p in db.scalars(select(NutritionPlan).where(NutritionPlan.athlete_id == athlete.id).order_by(NutritionPlan.id))
        if _active_on(p, day)
    ]

    log = db.scalar(select(DailyLog).where(DailyLog.athlete_id == athlete.id, DailyLog.log_date == day))
    return {
        "date": day,
        "athlete": {"id": athlete.id, "full_name": athlete.full_name},
        "sessions": _athlete_sessions(db, athlete.id, ctx.club_id, start, end),
        "events": [PersonalEventRead.model_validate(e) for e in events],
        "workouts": workouts,
        "nutrition": nutrition,
        "log": DailyLogRead.model_validate(log) if log else DailyLogRead(log_date=day),
    }


@router.get("/week", summary="Краткая сводка недели (количество занятий и дел по дням)")
def my_week(ctx: MemberCtx, db: DB, start: date = Query(default_factory=date.today), athlete_id: int | None = None):
    athlete = resolve_athlete(db, ctx, athlete_id)
    s, _ = _day_bounds(start)
    e = s + timedelta(days=7)
    sessions = _athlete_sessions(db, athlete.id, ctx.club_id, s, e)
    events = db.scalars(
        select(PersonalEvent).where(PersonalEvent.athlete_id == athlete.id, PersonalEvent.start_at >= s, PersonalEvent.start_at < e)
    ).all()
    days = []
    for i in range(7):
        d = start + timedelta(days=i)
        days.append(
            {
                "date": d,
                "sessions": sum(1 for x in sessions if x["start_at"].date() == d),
                "events": sum(1 for x in events if x.start_at.date() == d),
                "colors": list({x["color"] for x in sessions if x["start_at"].date() == d}),
            }
        )
    return days


@router.put("/day/log", response_model=DailyLogRead, summary="Дневник: вода, сон, настроение, вес, отметки")
def save_log(payload: DailyLogIn, ctx: MemberCtx, db: DB):
    athlete = resolve_athlete(db, ctx, payload.athlete_id)
    log = db.scalar(select(DailyLog).where(DailyLog.athlete_id == athlete.id, DailyLog.log_date == payload.log_date))
    if log is None:
        log = DailyLog(club_id=ctx.club_id, athlete_id=athlete.id, log_date=payload.log_date, completed=[])
        db.add(log)
    for key, value in payload.model_dump(exclude_unset=True, exclude={"athlete_id", "log_date"}).items():
        setattr(log, key, value)
    db.commit()
    db.refresh(log)
    return log


@router.get("/logs", response_model=list[DailyLogRead], summary="История дневника (для графиков)")
def logs(ctx: MemberCtx, db: DB, days: int = Query(30, ge=1, le=365), athlete_id: int | None = None):
    athlete = resolve_athlete(db, ctx, athlete_id)
    since = date.today() - timedelta(days=days - 1)
    return db.scalars(
        select(DailyLog).where(DailyLog.athlete_id == athlete.id, DailyLog.log_date >= since).order_by(DailyLog.log_date)
    ).all()


# ---------------------------------------------------------------- personal events
@router.get("/events", response_model=list[PersonalEventRead])
def list_events(ctx: MemberCtx, db: DB, date_from: date, date_to: date, athlete_id: int | None = None):
    athlete = resolve_athlete(db, ctx, athlete_id)
    s, _ = _day_bounds(date_from)
    _, e = _day_bounds(date_to)
    return db.scalars(
        select(PersonalEvent)
        .where(PersonalEvent.athlete_id == athlete.id, PersonalEvent.start_at >= s, PersonalEvent.start_at < e)
        .order_by(PersonalEvent.start_at)
    ).all()


@router.post("/events", response_model=PersonalEventRead, status_code=201)
def create_event(payload: PersonalEventCreate, ctx: MemberCtx, db: DB):
    athlete = resolve_athlete(db, ctx, payload.athlete_id)
    event = PersonalEvent(**payload.model_dump(exclude={"athlete_id"}), athlete_id=athlete.id, club_id=ctx.club_id)
    db.add(event)
    db.commit()
    db.refresh(event)
    return event


@router.patch("/events/{event_id}", response_model=PersonalEventRead)
def update_event(event_id: int, payload: PersonalEventUpdate, ctx: MemberCtx, db: DB):
    event = get_owned(db, PersonalEvent, event_id, ctx.club_id, "Событие")
    resolve_athlete(db, ctx, event.athlete_id)
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(event, key, value)
    if event.end_at <= event.start_at:
        event.end_at = event.start_at + timedelta(minutes=30)
    db.commit()
    db.refresh(event)
    return event


@router.delete("/events/{event_id}", status_code=204)
def delete_event(event_id: int, ctx: MemberCtx, db: DB):
    event = get_owned(db, PersonalEvent, event_id, ctx.club_id, "Событие")
    resolve_athlete(db, ctx, event.athlete_id)
    db.delete(event)
    db.commit()


# ---------------------------------------------------------------- my groups
@router.get("/groups", summary="Мои группы: тренер, зал и недельное расписание")
def my_groups(ctx: MemberCtx, db: DB, athlete_id: int | None = None):
    athlete = resolve_athlete(db, ctx, athlete_id)
    result = []
    for member in db.scalars(select(GroupMember).where(GroupMember.athlete_id == athlete.id)):
        g = db.get(Group, member.group_id)
        coach = db.get(Coach, g.coach_id) if g.coach_id else None
        direction = db.get(SportDirection, g.direction_id)
        slots = weekly_slots(db, g.id)
        halls = {h.id: h.name for h in db.scalars(select(Hall).where(Hall.id.in_({s["hall_id"] for s in slots if s["hall_id"]})))}
        next_session = db.scalar(
            select(TrainingSession)
            .where(
                TrainingSession.group_id == g.id,
                TrainingSession.status == SessionStatus.scheduled,
                TrainingSession.start_at >= datetime.now(),
            )
            .order_by(TrainingSession.start_at)
        )
        result.append(
            {
                "id": g.id,
                "name": g.name,
                "level": g.level,
                "role": member.role,
                "jersey_number": member.jersey_number,
                "joined_at": member.joined_at,
                "direction": {"name": direction.name, "color": direction.color} if direction else None,
                "coach": {"id": coach.id, "full_name": coach.full_name, "user_id": coach.user_id, "specialization": coach.specialization}
                if coach
                else None,
                "slots": [{**s, "hall": halls.get(s["hall_id"])} for s in slots],
                "next_session": {"start_at": next_session.start_at, "end_at": next_session.end_at} if next_session else None,
            }
        )
    return result
