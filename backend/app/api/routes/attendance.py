from datetime import date, datetime, timedelta

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import select

from app.api.deps import DB, StaffCtx, get_owned
from app.core.enums import AttendanceStatus, CheckInMethod, Role, SessionStatus
from app.models import Athlete, Attendance, Coach, TrainingSession
from app.schemas.training import AthleteMini, AttendanceBulkMark, AttendanceRead, ScanIn, ScanResult
from app.services import attendance as svc
from app.services.subscriptions import find_usable

router = APIRouter(prefix="/attendance", tags=["Attendance"])


def _ensure_coach_owns(db: DB, ctx, session: TrainingSession) -> None:
    """Coaches may only mark their own sessions; admins/managers may mark any."""
    if ctx.role == Role.coach:
        coach_id = db.scalar(select(Coach.id).where(Coach.user_id == ctx.user.id))
        if session.coach_id != coach_id:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Это занятие другого тренера")


@router.get("", response_model=list[AttendanceRead])
def list_attendance(
    ctx: StaffCtx,
    db: DB,
    session_id: int | None = None,
    athlete_id: int | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = Query(300, le=2000),
):
    stmt = select(Attendance).where(Attendance.club_id == ctx.club_id)
    if session_id:
        stmt = stmt.where(Attendance.session_id == session_id)
    if athlete_id:
        stmt = stmt.where(Attendance.athlete_id == athlete_id)
    if date_from:
        stmt = stmt.where(Attendance.checked_at >= datetime.combine(date_from, datetime.min.time()))
    if date_to:
        stmt = stmt.where(Attendance.checked_at < datetime.combine(date_to + timedelta(days=1), datetime.min.time()))
    return db.scalars(stmt.order_by(Attendance.checked_at.desc()).limit(limit)).all()


@router.post("/sessions/{session_id}", response_model=list[AttendanceRead], summary="Отметить посещаемость занятия")
def mark_session(session_id: int, payload: AttendanceBulkMark, ctx: StaffCtx, db: DB):
    session = get_owned(db, TrainingSession, session_id, ctx.club_id, "Занятие")
    if session.status == SessionStatus.cancelled:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Занятие отменено")
    _ensure_coach_owns(db, ctx, session)
    result = []
    for item in payload.items:
        athlete = get_owned(db, Athlete, item.athlete_id, ctx.club_id, "Спортсмен")
        att, _ = svc.mark(
            db, club_id=ctx.club_id, athlete=athlete, session=session, status=item.status, user=ctx.user, note=item.note
        )
        result.append(att)
    db.commit()
    return result


@router.post("/scan", response_model=ScanResult, summary="Check-in по QR-коду")
def scan(payload: ScanIn, ctx: StaffCtx, db: DB):
    token = payload.qr_token.strip().removeprefix("GF:")
    athlete = db.scalar(select(Athlete).where(Athlete.qr_token == token, Athlete.club_id == ctx.club_id))
    if athlete is None:
        return ScanResult(ok=False, message="QR-код не распознан")
    mini = AthleteMini.model_validate(athlete)
    if athlete.status != "active":
        return ScanResult(ok=False, message="Спортсмен в архиве", athlete=mini)

    session = (
        get_owned(db, TrainingSession, payload.session_id, ctx.club_id, "Занятие")
        if payload.session_id
        else svc.find_session_for_checkin(db, ctx.club_id, athlete.id)
    )
    if session is None and svc.already_checked_in_today(db, athlete.id):
        return ScanResult(ok=False, message="Сегодня уже отмечен(а)", athlete=mini)
    if session is not None:
        existing = db.scalar(
            select(Attendance).where(Attendance.session_id == session.id, Attendance.athlete_id == athlete.id)
        )
        if existing and existing.status in (AttendanceStatus.present, AttendanceStatus.late):
            return ScanResult(ok=False, message="Уже отмечен(а) на этом занятии", athlete=mini, session_title=session.title)

    att, warning = svc.mark(
        db,
        club_id=ctx.club_id,
        athlete=athlete,
        session=session,
        status=AttendanceStatus.present,
        method=CheckInMethod.qr,
        user=ctx.user,
    )
    db.commit()
    sub = find_usable(db, athlete.id, date.today(), session.direction_id if session else None)
    return ScanResult(
        ok=True,
        message="Добро пожаловать!" if not warning else "Отмечен(а) без абонемента",
        athlete=mini,
        session_title=session.title if session else "Свободное посещение",
        visits_left=sub.visits_left if sub else None,
        subscription_end=sub.end_date if sub else None,
        warning=warning,
    )


@router.delete("/{attendance_id}", status_code=204)
def delete_attendance(attendance_id: int, ctx: StaffCtx, db: DB):
    att = get_owned(db, Attendance, attendance_id, ctx.club_id, "Отметка")
    if att.session_id:
        _ensure_coach_owns(db, ctx, db.get(TrainingSession, att.session_id))
    svc.return_visit(db, att)
    db.delete(att)
    db.commit()
