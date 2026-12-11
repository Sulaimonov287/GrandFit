"""Super Admin panel: SaaS management across all tenants."""

from datetime import date, datetime, timedelta

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import EmailStr, Field
from sqlalchemy import delete as sa_delete
from sqlalchemy import func, select

from app.api.deps import DB, SuperAdmin
from app.core.enums import ApplicationStatus, ClubStatus, Role
from app.core.security import hash_password
from app.models import Athlete, Club, ClubApplication, SaasPlan, User
from app.schemas.common import Schema
from app.services import email as mail
from app.services.home import HOME_CLUB_SLUG, NOT_HOME
from app.models.base import now_local
from app.schemas.platform import (
    PlanCreate,
    PlanRead,
    PlanUpdate,
    PlatformAnalytics,
    PlatformClubRead,
    PlatformClubUpdate,
)

router = APIRouter(prefix="/platform", tags=["Super Admin"])

PAYING = (ClubStatus.active,)


@router.get("/clubs", response_model=list[PlatformClubRead])
def list_clubs(_: SuperAdmin, db: DB, q: str | None = None, status_: ClubStatus | None = Query(None, alias="status")):
    stmt = select(Club).where(NOT_HOME)
    if q:
        stmt = stmt.where(Club.name.ilike(f"%{q}%") | Club.email.ilike(f"%{q}%"))
    if status_:
        stmt = stmt.where(Club.status == status_)
    clubs = db.scalars(stmt.order_by(Club.created_at.desc())).all()
    athletes = dict(db.execute(select(Athlete.club_id, func.count(Athlete.id)).group_by(Athlete.club_id)).all())
    users = dict(db.execute(select(User.club_id, func.count(User.id)).group_by(User.club_id)).all())
    return [
        PlatformClubRead.model_validate(c).model_copy(
            update={
                "plan_name": c.plan.name if c.plan else None,
                "athletes_count": athletes.get(c.id, 0),
                "users_count": users.get(c.id, 0),
            }
        )
        for c in clubs
    ]


@router.patch("/clubs/{club_id}", response_model=PlatformClubRead, summary="Блокировка / тариф клуба")
def update_club(club_id: int, payload: PlatformClubUpdate, _: SuperAdmin, db: DB):
    club = db.get(Club, club_id)
    if club is None or club.slug == HOME_CLUB_SLUG:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Клуб не найден")
    data = payload.model_dump(exclude_unset=True)
    if data.get("plan_id") and db.get(SaasPlan, data["plan_id"]) is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Тариф не найден")
    if "status" in data and data["status"] != club.status:
        club.status_changed_at = now_local()
    for key, value in data.items():
        setattr(club, key, value)
    db.commit()
    db.refresh(club)
    return PlatformClubRead.model_validate(club).model_copy(update={"plan_name": club.plan.name if club.plan else None})


@router.get("/plans", response_model=list[PlanRead])
def list_plans(_: SuperAdmin, db: DB):
    return db.scalars(select(SaasPlan).order_by(SaasPlan.price_month)).all()


@router.post("/plans", response_model=PlanRead, status_code=201)
def create_plan(payload: PlanCreate, _: SuperAdmin, db: DB):
    plan = SaasPlan(**payload.model_dump())
    db.add(plan)
    db.commit()
    db.refresh(plan)
    return plan


@router.patch("/plans/{plan_id}", response_model=PlanRead)
def update_plan(plan_id: int, payload: PlanUpdate, _: SuperAdmin, db: DB):
    plan = db.get(SaasPlan, plan_id)
    if plan is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Тариф не найден")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(plan, key, value)
    db.commit()
    return plan


@router.get("/analytics", response_model=PlatformAnalytics, summary="MRR, ARR, Churn")
def analytics(_: SuperAdmin, db: DB):
    clubs = db.scalars(select(Club).where(NOT_HOME)).all()
    by_status = {s: 0 for s in ClubStatus}
    for c in clubs:
        by_status[c.status] += 1

    mrr = sum(float(c.plan.price_month) for c in clubs if c.status in PAYING and c.plan)

    # churn for the last 30 days = clubs that left / clubs that existed 30 days ago
    month_ago = now_local() - timedelta(days=30)
    churned = sum(
        1
        for c in clubs
        if c.status in (ClubStatus.cancelled, ClubStatus.suspended) and c.status_changed_at >= month_ago
    )
    base = sum(1 for c in clubs if c.created_at < month_ago) or 1
    churn_rate = round(churned / base * 100, 2)

    today = date.today()
    growth = []
    cursor = today.replace(day=1)
    months = []
    for _ in range(6):
        months.append(cursor)
        cursor = (cursor - timedelta(days=1)).replace(day=1)
    for m in reversed(months):
        nxt = (m.replace(day=28) + timedelta(days=4)).replace(day=1)
        end = datetime.combine(nxt, datetime.min.time())
        growth.append({"month": m.strftime("%Y-%m"), "clubs": sum(1 for c in clubs if c.created_at < end)})

    plans = db.scalars(select(SaasPlan)).all()
    by_plan = [
        {
            "plan": p.name,
            "clubs": sum(1 for c in clubs if c.plan_id == p.id),
            "mrr": sum(float(p.price_month) for c in clubs if c.plan_id == p.id and c.status in PAYING),
        }
        for p in plans
    ]

    return PlatformAnalytics(
        clubs_total=len(clubs),
        clubs_active=by_status[ClubStatus.active],
        clubs_trial=by_status[ClubStatus.trial],
        clubs_suspended=by_status[ClubStatus.suspended] + by_status[ClubStatus.cancelled],
        athletes_total=db.scalar(select(func.count(Athlete.id)).join(Club, Club.id == Athlete.club_id).where(NOT_HOME)) or 0,
        mrr=round(mrr, 2),
        arr=round(mrr * 12, 2),
        churn_rate=churn_rate,
        growth=growth,
        by_plan=by_plan,
    )


# ---------------------------------------------------------------- club applications
class ClubApplicationRead(Schema):
    id: int
    status: ApplicationStatus
    club_id: int
    club_name: str
    owner_name: str
    email: str
    phone: str | None = None
    city: str | None = None
    sports: str | None = None
    message: str | None = None
    reject_reason: str | None = None
    created_at: datetime
    reviewed_at: datetime | None = None


class RejectClubIn(Schema):
    reason: str | None = Field(default=None, max_length=300)


def _app_view(a: ClubApplication) -> ClubApplicationRead:
    return ClubApplicationRead(
        id=a.id, status=a.status, club_id=a.club_id, club_name=a.club.name, owner_name=a.user.full_name, email=a.user.email,
        phone=a.user.phone, city=a.city, sports=a.sports, message=a.message, reject_reason=a.reject_reason,
        created_at=a.created_at, reviewed_at=a.reviewed_at,
    )


def _pending_app(db: DB, application_id: int) -> ClubApplication:
    app_ = db.get(ClubApplication, application_id)
    if app_ is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Заявка не найдена")
    if app_.status != ApplicationStatus.pending:
        raise HTTPException(status.HTTP_409_CONFLICT, "Заявка уже рассмотрена")
    return app_


@router.get("/club-applications", response_model=list[ClubApplicationRead], summary="Заявки на открытие клубов")
def club_applications(_: SuperAdmin, db: DB, status_: ApplicationStatus | None = Query(None, alias="status")):
    stmt = select(ClubApplication)
    if status_:
        stmt = stmt.where(ClubApplication.status == status_)
    return [_app_view(a) for a in db.scalars(stmt.order_by(ClubApplication.created_at.desc()))]


@router.get("/club-applications/pending-count")
def club_applications_pending(_: SuperAdmin, db: DB):
    return {"count": db.scalar(select(func.count(ClubApplication.id)).where(ClubApplication.status == ApplicationStatus.pending))}


@router.post("/club-applications/{application_id}/approve", response_model=ClubApplicationRead, summary="Одобрить: клуб открывается, владелец может войти")
def approve_club(application_id: int, admin: SuperAdmin, db: DB):
    app_ = _pending_app(db, application_id)
    app_.status = ApplicationStatus.approved
    app_.reviewed_by_id, app_.reviewed_at = admin.id, now_local()
    club = app_.club
    club.status = ClubStatus.trial
    club.status_changed_at = now_local()
    club.plan_expires_at = date.today() + timedelta(days=14)  # trial starts from approval
    app_.user.is_active = True
    db.commit()
    if mail.events_enabled():
        mail.queue(app_.user.email, f"Клуб «{club.name}» одобрен", "Ваш клуб открыт в GrandFit",
                   f"Заявка одобрена — можно входить. Пробный период 14 дней уже начался. Войдите с email {app_.user.email}.",
                   club_id=club.id, kind="club_approved", club_name=club.name, cta_label="Войти", cta_path="/login")
    db.refresh(app_)
    return _app_view(app_)


@router.post("/club-applications/{application_id}/reject", response_model=ClubApplicationRead, summary="Отклонить заявку на клуб")
def reject_club(application_id: int, payload: RejectClubIn, admin: SuperAdmin, db: DB):
    app_ = _pending_app(db, application_id)
    app_.status = ApplicationStatus.rejected
    app_.reviewed_by_id, app_.reviewed_at = admin.id, now_local()
    app_.reject_reason = payload.reason
    app_.club.status = ClubStatus.rejected
    app_.club.status_changed_at = now_local()
    db.commit()
    if mail.events_enabled():
        reason = f" Причина: {payload.reason}" if payload.reason else ""
        mail.queue(app_.user.email, "Заявка на клуб отклонена", "Заявка на открытие клуба отклонена",
                   f"К сожалению, заявку на клуб «{app_.club.name}» отклонили.{reason}", kind="club_rejected")
    db.refresh(app_)
    return _app_view(app_)


# ---------------------------------------------------------------- full control
# The platform owner can remove clubs and tariffs and manage every account on the platform.


@router.delete("/clubs/{club_id}", status_code=204, summary="Удалить клуб со всеми данными")
def delete_club(club_id: int, _: SuperAdmin, db: DB):
    club = db.get(Club, club_id)
    if club is None or club.slug == HOME_CLUB_SLUG:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Клуб не найден")
    if db.scalar(select(User.id).where(User.club_id == club_id, User.role == Role.super_admin)):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "В клубе есть администратор платформы — сначала отвяжите его")
    db.expunge(club)
    db.execute(sa_delete(Club).where(Club.id == club_id))  # ON DELETE CASCADE removes everything of the club
    db.commit()


@router.delete("/plans/{plan_id}", status_code=204, summary="Удалить SaaS-тариф")
def delete_plan(plan_id: int, _: SuperAdmin, db: DB):
    plan = db.get(SaasPlan, plan_id)
    if plan is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Тариф не найден")
    for club in db.scalars(select(Club).where(Club.plan_id == plan_id)):
        club.plan_id = None
    db.delete(plan)
    db.commit()


class PlatformUserRead(Schema):
    id: int
    email: str
    full_name: str
    phone: str | None = None
    role: Role
    is_active: bool
    club_id: int | None = None
    club_name: str | None = None
    created_at: datetime


class PlatformUserCreate(Schema):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    phone: str | None = None
    role: Role
    club_id: int | None = None
    password: str = Field(min_length=6, max_length=128)


class PlatformUserUpdate(Schema):
    email: EmailStr | None = None
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    phone: str | None = None
    role: Role | None = None
    club_id: int | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=6, max_length=128)


def _user_view(u: User) -> PlatformUserRead:
    return PlatformUserRead.model_validate(u).model_copy(update={"club_name": u.club.name if u.club else None})


def _check_club(db: DB, role: Role, club_id: int | None) -> None:
    if role == Role.super_admin:
        return
    if club_id is None or db.get(Club, club_id) is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Выберите клуб для этой роли")


def _other_supers(db: DB, user_id: int) -> int:
    return db.scalar(select(func.count(User.id)).where(User.role == Role.super_admin, User.is_active.is_(True), User.id != user_id)) or 0


@router.get("/users", response_model=list[PlatformUserRead], summary="Все пользователи платформы")
def list_users(_: SuperAdmin, db: DB, q: str | None = None, role: Role | None = None, club_id: int | None = None, limit: int = Query(500, le=2000)):
    stmt = select(User)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(User.full_name.ilike(like) | User.email.ilike(like) | User.phone.ilike(like))
    if role:
        stmt = stmt.where(User.role == role)
    if club_id:
        stmt = stmt.where(User.club_id == club_id)
    return [_user_view(u) for u in db.scalars(stmt.order_by(User.created_at.desc()).limit(limit))]


@router.post("/users", response_model=PlatformUserRead, status_code=201, summary="Создать пользователя в любом клубе")
def create_user(payload: PlatformUserCreate, _: SuperAdmin, db: DB):
    email = payload.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email уже используется")
    _check_club(db, payload.role, payload.club_id)
    user = User(
        email=email, full_name=payload.full_name, phone=payload.phone, role=payload.role,
        club_id=None if payload.role == Role.super_admin else payload.club_id,
        hashed_password=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return _user_view(user)


@router.patch("/users/{user_id}", response_model=PlatformUserRead, summary="Изменить пользователя: роль, клуб, доступ, пароль")
def update_user(user_id: int, payload: PlatformUserUpdate, admin: SuperAdmin, db: DB):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Пользователь не найден")
    data = payload.model_dump(exclude_unset=True)
    losing_super = user.role == Role.super_admin and (data.get("role", user.role) != Role.super_admin or data.get("is_active") is False)
    if user.id == admin.id and losing_super:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Нельзя снять права или отключить самого себя")
    if losing_super and _other_supers(db, user.id) == 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Это последний администратор платформы")
    if "email" in data:
        data["email"] = data["email"].lower()
        if db.scalar(select(User.id).where(User.email == data["email"], User.id != user.id)):
            raise HTTPException(status.HTTP_409_CONFLICT, "Email уже используется")
    role = data.get("role", user.role)
    club_id = data.get("club_id", user.club_id)
    _check_club(db, role, club_id)
    if role == Role.super_admin:
        data["club_id"] = None
    if password := data.pop("password", None):
        user.hashed_password = hash_password(password)
    for key, value in data.items():
        setattr(user, key, value)
    db.commit()
    db.refresh(user)
    return _user_view(user)


@router.delete("/users/{user_id}", status_code=204, summary="Удалить пользователя")
def delete_user(user_id: int, admin: SuperAdmin, db: DB):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Пользователь не найден")
    if user.id == admin.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Нельзя удалить самого себя")
    if user.role == Role.super_admin and _other_supers(db, user.id) == 0:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Это последний администратор платформы")
    db.expunge(user)
    db.execute(sa_delete(User).where(User.id == user_id))
    db.commit()
