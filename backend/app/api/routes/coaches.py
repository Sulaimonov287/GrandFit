from datetime import date, datetime, timedelta

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import or_, select

from app.api.deps import DB, AdminCtx, MemberCtx, get_owned
from app.core.enums import Role, SessionStatus
from app.core.security import hash_password
from app.models import Branch, Coach, Group, SportDirection, TrainingSession, User
from app.schemas.people import AccountIn, CoachCreate, CoachRead, CoachUpdate
from app.schemas.training import GroupRead, SessionRead

router = APIRouter(prefix="/coaches", tags=["Coaches"])


def _load_many(db: DB, model, ids: list[int], club_id: int):
    if not ids:
        return []
    items = db.scalars(select(model).where(model.id.in_(ids), model.club_id == club_id)).all()
    if len(items) != len(set(ids)):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Некорректный список {model.__tablename__}")
    return list(items)


def _create_account(db: DB, club_id: int, account: AccountIn, full_name: str, phone: str | None, role: Role) -> User:
    email = account.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email уже используется")
    user = User(
        club_id=club_id,
        email=email,
        hashed_password=hash_password(account.password),
        full_name=full_name,
        phone=phone,
        role=role,
    )
    db.add(user)
    db.flush()
    return user


@router.get("", response_model=list[CoachRead])
def list_coaches(
    ctx: MemberCtx,
    db: DB,
    q: str | None = None,
    direction_id: int | None = None,
    is_active: bool | None = None,
):
    stmt = select(Coach).where(Coach.club_id == ctx.club_id)
    if q:
        stmt = stmt.where(or_(Coach.full_name.ilike(f"%{q}%"), Coach.specialization.ilike(f"%{q}%")))
    if direction_id:
        stmt = stmt.where(Coach.directions.any(SportDirection.id == direction_id))
    if is_active is not None:
        stmt = stmt.where(Coach.is_active.is_(is_active))
    return db.scalars(stmt.order_by(Coach.full_name)).all()


@router.get("/{coach_id}", response_model=CoachRead)
def get_coach(coach_id: int, ctx: MemberCtx, db: DB):
    return get_owned(db, Coach, coach_id, ctx.club_id, "Тренер")


@router.post("", response_model=CoachRead, status_code=201)
def create_coach(payload: CoachCreate, ctx: AdminCtx, db: DB):
    data = payload.model_dump(exclude={"direction_ids", "branch_ids", "account"})
    coach = Coach(**data, club_id=ctx.club_id)
    coach.directions = _load_many(db, SportDirection, payload.direction_ids, ctx.club_id)
    coach.branches = _load_many(db, Branch, payload.branch_ids, ctx.club_id)
    if payload.account:
        user = _create_account(db, ctx.club_id, payload.account, payload.full_name, payload.phone, Role.coach)
        coach.user_id = user.id
        coach.email = coach.email or user.email
    db.add(coach)
    db.commit()
    db.refresh(coach)
    return coach


@router.patch("/{coach_id}", response_model=CoachRead)
def update_coach(coach_id: int, payload: CoachUpdate, ctx: AdminCtx, db: DB):
    coach = get_owned(db, Coach, coach_id, ctx.club_id, "Тренер")
    data = payload.model_dump(exclude_unset=True)
    if (ids := data.pop("direction_ids", None)) is not None:
        coach.directions = _load_many(db, SportDirection, ids, ctx.club_id)
    if (ids := data.pop("branch_ids", None)) is not None:
        coach.branches = _load_many(db, Branch, ids, ctx.club_id)
    account = data.pop("account", None)
    if account and coach.user_id is None:
        user = _create_account(db, ctx.club_id, AccountIn(**account), coach.full_name, coach.phone, Role.coach)
        coach.user_id = user.id
    for key, value in data.items():
        setattr(coach, key, value)
    db.commit()
    db.refresh(coach)
    return coach


@router.delete("/{coach_id}", status_code=204)
def delete_coach(coach_id: int, ctx: AdminCtx, db: DB):
    coach = get_owned(db, Coach, coach_id, ctx.club_id, "Тренер")
    db.delete(coach)
    db.commit()


@router.get("/{coach_id}/groups", response_model=list[GroupRead])
def coach_groups(coach_id: int, ctx: MemberCtx, db: DB):
    get_owned(db, Coach, coach_id, ctx.club_id, "Тренер")
    groups = db.scalars(select(Group).where(Group.club_id == ctx.club_id, Group.coach_id == coach_id)).all()
    return [GroupRead.model_validate(g).model_copy(update={"members_count": len(g.members)}) for g in groups]


@router.get("/{coach_id}/schedule", response_model=list[SessionRead])
def coach_schedule(
    coach_id: int,
    ctx: MemberCtx,
    db: DB,
    date_from: date = Query(default_factory=date.today),
    days: int = Query(7, ge=1, le=62),
):
    get_owned(db, Coach, coach_id, ctx.club_id, "Тренер")
    start = datetime.combine(date_from, datetime.min.time())
    return db.scalars(
        select(TrainingSession)
        .where(
            TrainingSession.club_id == ctx.club_id,
            TrainingSession.coach_id == coach_id,
            TrainingSession.status != SessionStatus.cancelled,
            TrainingSession.start_at >= start,
            TrainingSession.start_at < start + timedelta(days=days),
        )
        .order_by(TrainingSession.start_at)
    ).all()
