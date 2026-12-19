from fastapi import APIRouter, HTTPException, status
from sqlalchemy import delete as sa_delete
from sqlalchemy import select
from app.api.deps import DB, AdminCtx, MemberCtx, OwnerCtx, get_owned
from app.core.enums import Role
from app.core.security import hash_password
from app.models import Club, Coach, User
from app.schemas.auth import StaffCreate, StaffUpdate, UserRead
from app.schemas.club import ClubRead, ClubUpdate

router = APIRouter(tags=["Club"])

STAFF_ASSIGNABLE = {Role.club_admin, Role.manager, Role.coach}


def ensure_coach_card(db: DB, user: User) -> None:
    """A coach login needs a coach card: groups are led by cards, and «my athletes» come from those groups."""
    if user.role == Role.coach and not db.scalar(select(Coach.id).where(Coach.user_id == user.id)):
        db.add(Coach(club_id=user.club_id, user_id=user.id, full_name=user.full_name, phone=user.phone, email=user.email))


@router.get("/club", response_model=ClubRead, summary="Текущий клуб")
def get_club(ctx: MemberCtx, db: DB):
    club = db.get(Club, ctx.club_id)
    if club is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Клуб не найден")
    return club


@router.patch("/club", response_model=ClubRead, summary="Обновить профиль клуба")
def update_club(payload: ClubUpdate, ctx: OwnerCtx, db: DB):
    club = db.get(Club, ctx.club_id)
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(club, key, value)
    db.commit()
    return club


@router.get("/staff", response_model=list[UserRead], tags=["Staff"])
def list_staff(ctx: AdminCtx, db: DB):
    return db.scalars(
        select(User)
        .where(User.club_id == ctx.club_id, User.role.in_(list(STAFF_ASSIGNABLE)))
        .order_by(User.full_name)
    ).all()


@router.post("/staff", response_model=UserRead, status_code=201, tags=["Staff"])
def create_staff(payload: StaffCreate, ctx: OwnerCtx, db: DB):
    if payload.role not in STAFF_ASSIGNABLE:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Недопустимая роль сотрудника")
    email = payload.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email уже используется")
    user = User(
        club_id=ctx.club_id,
        email=email,
        hashed_password=hash_password(payload.password),
        full_name=payload.full_name,
        phone=payload.phone,
        role=payload.role,
    )
    db.add(user)
    db.flush()
    ensure_coach_card(db, user)
    db.commit()
    db.refresh(user)
    return user


@router.patch("/staff/{user_id}", response_model=UserRead, tags=["Staff"])
def update_staff(user_id: int, payload: StaffUpdate, ctx: OwnerCtx, db: DB):
    user = get_owned(db, User, user_id, ctx.club_id, "Сотрудник")
    data = payload.model_dump(exclude_unset=True)
    if "role" in data and data["role"] not in STAFF_ASSIGNABLE:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Недопустимая роль сотрудника")
    if user.id == ctx.user.id and (data.get("is_active") is False or data.get("role", user.role) != user.role):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Нельзя изменить собственную роль или отключить себя")
    for key, value in data.items():
        setattr(user, key, value)
    ensure_coach_card(db, user)
    db.commit()
    return user


@router.delete("/staff/{user_id}", status_code=204, tags=["Staff"], summary="Удалить сотрудника (менеджера, тренера, совладельца)")
def delete_staff(user_id: int, ctx: OwnerCtx, db: DB):
    user = get_owned(db, User, user_id, ctx.club_id, "Сотрудник")
    if user.role not in STAFF_ASSIGNABLE:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Это не сотрудник клуба")
    if user.id == ctx.user.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Нельзя удалить самого себя")
    if user.role == Role.club_admin and not db.scalar(
        select(User.id).where(User.club_id == ctx.club_id, User.role == Role.club_admin, User.is_active.is_(True), User.id != user.id)
    ):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "В клубе должен остаться хотя бы один владелец")
    db.expunge(user)
    db.execute(sa_delete(User).where(User.id == user_id))
    db.commit()
