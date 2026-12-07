from datetime import date, datetime, timedelta

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, select

from app.api.access import athlete_ids_for_user, get_visible_athlete
from app.api.deps import DB, MemberCtx, StaffCtx, ensure_fks, get_owned
from app.core.enums import COUNTED_ATTENDANCE, Role, SessionStatus
from app.models import Attendance, Booking, Coach, Group, GroupMember, Hall, SportDirection, TrainingSession
from app.schemas.training import (
    AthleteMini,
    BulkSessionCreate,
    BulkSessionResult,
    RosterItem,
    SessionCreate,
    SessionRead,
    SessionUpdate,
)
from app.services.schedule import find_conflicts, generate_recurring
from app.services.subscriptions import find_usable

router = APIRouter(prefix="/sessions", tags=["Schedule"])

FKS = {"group_id": Group, "direction_id": SportDirection, "coach_id": Coach, "hall_id": Hall}


def _with_counts(db: DB, sessions: list[TrainingSession]) -> list[SessionRead]:
    ids = [s.id for s in sessions]
    if not ids:
        return []
    booked = dict(
        db.execute(
            select(Booking.session_id, func.count(Booking.id)).where(Booking.session_id.in_(ids)).group_by(Booking.session_id)
        ).all()
    )
    attended = dict(
        db.execute(
            select(Attendance.session_id, func.count(Attendance.id))
            .where(Attendance.session_id.in_(ids), Attendance.status.in_(list(COUNTED_ATTENDANCE)))
            .group_by(Attendance.session_id)
        ).all()
    )
    return [
        SessionRead.model_validate(s).model_copy(
            update={"booked_count": booked.get(s.id, 0), "attended_count": attended.get(s.id, 0)}
        )
        for s in sessions
    ]


def _raise_on_conflicts(conflicts: list[dict]) -> None:
    if conflicts:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            detail={"message": "Конфликт расписания", "conflicts": conflicts},
        )


@router.get("", response_model=list[SessionRead])
def list_sessions(
    ctx: MemberCtx,
    db: DB,
    date_from: date = Query(default_factory=lambda: date.today() - timedelta(days=date.today().weekday())),
    date_to: date | None = None,
    coach_id: int | None = None,
    hall_id: int | None = None,
    direction_id: int | None = None,
    group_id: int | None = None,
    include_cancelled: bool = False,
    mine: bool = False,
):
    date_to = date_to or date_from + timedelta(days=6)
    if (date_to - date_from).days > 92:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Период не более 3 месяцев")
    stmt = select(TrainingSession).where(
        TrainingSession.club_id == ctx.club_id,
        TrainingSession.start_at >= datetime.combine(date_from, datetime.min.time()),
        TrainingSession.start_at < datetime.combine(date_to + timedelta(days=1), datetime.min.time()),
    )
    if not include_cancelled:
        stmt = stmt.where(TrainingSession.status != SessionStatus.cancelled)
    for column, value in (
        (TrainingSession.coach_id, coach_id),
        (TrainingSession.hall_id, hall_id),
        (TrainingSession.direction_id, direction_id),
        (TrainingSession.group_id, group_id),
    ):
        if value:
            stmt = stmt.where(column == value)

    if mine and ctx.role == Role.coach:
        coach_id_ = db.scalar(select(Coach.id).where(Coach.user_id == ctx.user.id))
        stmt = stmt.where(TrainingSession.coach_id == coach_id_)
    allowed = athlete_ids_for_user(db, ctx)
    if allowed is not None:  # athletes/parents: their groups + bookings
        group_ids = select(GroupMember.group_id).where(GroupMember.athlete_id.in_(allowed))
        booked_ids = select(Booking.session_id).where(Booking.athlete_id.in_(allowed))
        stmt = stmt.where(TrainingSession.group_id.in_(group_ids) | TrainingSession.id.in_(booked_ids))
    return _with_counts(db, list(db.scalars(stmt.order_by(TrainingSession.start_at))))


@router.post("", response_model=SessionRead, status_code=201)
def create_session(payload: SessionCreate, ctx: StaffCtx, db: DB, force: bool = False):
    data = payload.model_dump()
    ensure_fks(db, ctx.club_id, data, FKS)
    if data.get("group_id"):
        group = db.get(Group, data["group_id"])
        data["direction_id"] = data.get("direction_id") or group.direction_id
        data["coach_id"] = data.get("coach_id") or group.coach_id
        data["hall_id"] = data.get("hall_id") or group.hall_id
        data["capacity"] = data.get("capacity") or group.capacity
    if not force:
        _raise_on_conflicts(
            find_conflicts(
                db,
                club_id=ctx.club_id,
                start_at=data["start_at"],
                end_at=data["end_at"],
                hall_id=data.get("hall_id"),
                coach_id=data.get("coach_id"),
            )
        )
    session = TrainingSession(**data, club_id=ctx.club_id)
    db.add(session)
    db.commit()
    db.refresh(session)
    return _with_counts(db, [session])[0]


@router.post("/bulk", response_model=BulkSessionResult, status_code=201, summary="Повторяющееся расписание")
def create_bulk(payload: BulkSessionCreate, ctx: StaffCtx, db: DB):
    group = get_owned(db, Group, payload.group_id, ctx.club_id, "Группа")
    ensure_fks(db, ctx.club_id, payload.model_dump(), {"hall_id": Hall, "coach_id": Coach})
    created, skipped = generate_recurring(
        db,
        club_id=ctx.club_id,
        group=group,
        title=payload.title,
        hall_id=payload.hall_id,
        coach_id=payload.coach_id,
        weekdays=payload.weekdays,
        start_time=payload.start_time,
        end_time=payload.end_time,
        date_from=payload.date_from,
        date_to=payload.date_to,
    )
    db.commit()
    return BulkSessionResult(created=created, skipped=skipped)


@router.get("/{session_id}", response_model=SessionRead)
def get_session(session_id: int, ctx: MemberCtx, db: DB):
    return _with_counts(db, [get_owned(db, TrainingSession, session_id, ctx.club_id, "Занятие")])[0]


@router.patch("/{session_id}", response_model=SessionRead)
def update_session(session_id: int, payload: SessionUpdate, ctx: StaffCtx, db: DB, force: bool = False):
    session = get_owned(db, TrainingSession, session_id, ctx.club_id, "Занятие")
    data = payload.model_dump(exclude_unset=True)
    ensure_fks(db, ctx.club_id, data, FKS)
    start_at = data.get("start_at", session.start_at)
    end_at = data.get("end_at", session.end_at)
    if end_at <= start_at:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Время окончания должно быть позже начала")
    if not force and data.get("status") != SessionStatus.cancelled:
        _raise_on_conflicts(
            find_conflicts(
                db,
                club_id=ctx.club_id,
                start_at=start_at,
                end_at=end_at,
                hall_id=data.get("hall_id", session.hall_id),
                coach_id=data.get("coach_id", session.coach_id),
                exclude_id=session.id,
            )
        )
    for key, value in data.items():
        setattr(session, key, value)
    db.commit()
    return _with_counts(db, [session])[0]


@router.post("/{session_id}/cancel", response_model=SessionRead)
def cancel_session(session_id: int, ctx: StaffCtx, db: DB):
    session = get_owned(db, TrainingSession, session_id, ctx.club_id, "Занятие")
    session.status = SessionStatus.cancelled
    db.commit()
    return _with_counts(db, [session])[0]


@router.delete("/{session_id}", status_code=204)
def delete_session(session_id: int, ctx: StaffCtx, db: DB):
    db.delete(get_owned(db, TrainingSession, session_id, ctx.club_id, "Занятие"))
    db.commit()


# ---------------------------------------------------------------- roster & booking
@router.get("/{session_id}/roster", response_model=list[RosterItem], summary="Список участников занятия")
def session_roster(session_id: int, ctx: StaffCtx, db: DB):
    session = get_owned(db, TrainingSession, session_id, ctx.club_id, "Занятие")
    athletes: dict[int, tuple] = {}
    if session.group_id:
        group = db.get(Group, session.group_id)
        for m in group.members:
            athletes[m.athlete_id] = (m.athlete, "group")
    for b in db.scalars(select(Booking).where(Booking.session_id == session.id)):
        athletes.setdefault(b.athlete_id, (b.athlete, "booking"))
    marks = {
        a.athlete_id: a for a in db.scalars(select(Attendance).where(Attendance.session_id == session.id))
    }
    for athlete_id, att in marks.items():
        athletes.setdefault(athlete_id, (att.athlete, "walk-in"))

    day = session.start_at.date()
    rows = []
    for athlete_id, (athlete, source) in athletes.items():
        sub = find_usable(db, athlete_id, day, session.direction_id)
        att = marks.get(athlete_id)
        if att and att.subscription_id:
            has_sub = True
        else:
            has_sub = sub is not None
        rows.append(
            RosterItem(
                athlete=AthleteMini.model_validate(athlete),
                source=source,
                attendance_status=att.status if att else None,
                has_subscription=has_sub,
                visits_left=sub.visits_left if sub else None,
            )
        )
    return sorted(rows, key=lambda r: r.athlete.full_name)


@router.post("/{session_id}/book", status_code=201, summary="Записаться на занятие")
def book_session(session_id: int, ctx: MemberCtx, db: DB, athlete_id: int | None = None):
    session = get_owned(db, TrainingSession, session_id, ctx.club_id, "Занятие")
    if athlete_id is None:
        allowed = athlete_ids_for_user(db, ctx) or []
        if len(allowed) != 1:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Укажите athlete_id")
        athlete_id = allowed[0]
    athlete = get_visible_athlete(db, ctx, athlete_id)
    if session.status != SessionStatus.scheduled or session.start_at < datetime.now():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Запись на это занятие закрыта")
    if db.scalar(select(Booking.id).where(Booking.session_id == session.id, Booking.athlete_id == athlete.id)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Вы уже записаны")
    if session.capacity:
        taken = db.scalar(select(func.count(Booking.id)).where(Booking.session_id == session.id)) or 0
        if session.group_id:
            taken += len(db.get(Group, session.group_id).members)
        if taken >= session.capacity:
            raise HTTPException(status.HTTP_409_CONFLICT, "Мест нет")
    db.add(Booking(session_id=session.id, athlete_id=athlete.id))
    db.commit()
    return {"detail": "Вы записаны", "session_id": session.id, "athlete_id": athlete.id}


@router.delete("/{session_id}/book", status_code=204, summary="Отменить запись")
def cancel_booking(session_id: int, ctx: MemberCtx, db: DB, athlete_id: int | None = None):
    get_owned(db, TrainingSession, session_id, ctx.club_id, "Занятие")
    if athlete_id is None:
        allowed = athlete_ids_for_user(db, ctx) or []
        athlete_id = allowed[0] if len(allowed) == 1 else None
    if athlete_id is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Укажите athlete_id")
    get_visible_athlete(db, ctx, athlete_id)
    booking = db.scalar(select(Booking).where(Booking.session_id == session_id, Booking.athlete_id == athlete_id))
    if booking:
        db.delete(booking)
        db.commit()
