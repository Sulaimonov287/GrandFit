import re
import secrets
from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.core.enums import ClubStatus, Role
from app.core.security import create_access_token, hash_password, verify_password
from app.core.enums import ApplicationStatus
from app.models import Athlete, Branch, Club, ClubApplication, CoachApplication, SaasPlan, User
from app.models.base import now_local
from app.schemas.auth import ClubApplicationSent, PasswordChange, ProfileUpdate, RegisterClubIn, RegisterHomeIn, TokenResponse, UserRead
from app.services import email as mail
from app.services.home import get_home_club

router = APIRouter(prefix="/auth", tags=["Auth"])

_TRANSLIT = str.maketrans(
    "абвгдеёжзийклмнопрстуфхцчшщъыьэюя",
    "abvgdeejziiklmnoprstufhccss_y_eua",
)


def slugify(value: str) -> str:
    value = value.lower().translate(_TRANSLIT)
    value = re.sub(r"[^a-z0-9]+", "-", value).strip("-")
    return value[:60] or "club"


def unique_slug(db: DB, name: str) -> str:
    base = slugify(name)
    slug = base
    while db.scalar(select(Club.id).where(Club.slug == slug)):
        slug = f"{base}-{secrets.token_hex(2)}"
    return slug


def _token_response(user: User) -> TokenResponse:
    token = create_access_token(user.id, {"role": user.role.value, "club_id": user.club_id})
    return TokenResponse(access_token=token, user=UserRead.model_validate(user))


@router.post("/login", response_model=TokenResponse, summary="Вход (OAuth2 password flow, username = email)")
def login(form: Annotated[OAuth2PasswordRequestForm, Depends()], db: DB):
    user = db.scalar(select(User).where(User.email == form.username.strip().lower()))
    if user is None or not verify_password(form.password, user.hashed_password):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Неверный email или пароль")
    if not user.is_active:
        club_app = db.scalar(select(ClubApplication).where(ClubApplication.user_id == user.id))
        if club_app and club_app.status == ApplicationStatus.pending:
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Заявка на открытие клуба «{club_app.club.name}» на проверке у администрации GrandFit. Мы сообщим на email, когда её одобрят.")
        if club_app and club_app.status == ApplicationStatus.rejected:
            reason = f": {club_app.reject_reason}" if club_app.reject_reason else ""
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Заявка на открытие клуба отклонена{reason}")
        application = db.scalar(select(CoachApplication).where(CoachApplication.user_id == user.id))
        if application and application.status == ApplicationStatus.pending:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Ваша заявка тренера на рассмотрении у администратора клуба")
        if application and application.status == ApplicationStatus.rejected:
            reason = f": {application.reject_reason}" if application.reject_reason else ""
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Заявка тренера отклонена{reason}")
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Учётная запись отключена")
    if user.club and user.club.status in (ClubStatus.suspended, ClubStatus.cancelled):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Доступ клуба к платформе приостановлен")
    user.last_login_at = now_local()
    db.commit()
    return _token_response(user)


@router.post("/register-home", response_model=TokenResponse, status_code=201,
             summary="Регистрация «Тренируюсь дома»: свой аккаунт без клуба, вход сразу")
def register_home(payload: RegisterHomeIn, db: DB):
    email = payload.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Пользователь с таким email уже существует")
    home = get_home_club(db)
    user = User(
        club_id=home.id,
        email=email,
        hashed_password=hash_password(payload.password),
        full_name=payload.full_name,
        phone=payload.phone,
        role=Role.home_athlete,
    )
    db.add(user)
    db.flush()
    # the athlete profile behind plans, «Мой день» and the AI coach
    db.add(Athlete(
        club_id=home.id, user_id=user.id, full_name=payload.full_name, email=email, phone=payload.phone,
        gender=payload.gender, birth_date=payload.birth_date, goal=payload.goal,
    ))
    user.last_login_at = now_local()
    db.commit()
    db.refresh(user)
    return _token_response(user)


@router.post("/register-club", response_model=ClubApplicationSent, status_code=201,
             summary="Заявка на открытие клуба (вход — после одобрения администрацией платформы)")
def register_club(payload: RegisterClubIn, db: DB):
    email = payload.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Пользователь с таким email уже существует")

    trial_plan = db.scalar(select(SaasPlan).order_by(SaasPlan.price_month))
    club = Club(
        name=payload.club_name,
        slug=unique_slug(db, payload.club_name),
        email=email,
        phone=payload.phone,
        status=ClubStatus.pending,
        plan_id=trial_plan.id if trial_plan else None,
    )
    db.add(club)
    db.flush()
    db.add(Branch(club_id=club.id, name="Главный филиал"))
    user = User(
        club_id=club.id,
        email=email,
        hashed_password=hash_password(payload.password),
        full_name=payload.full_name,
        phone=payload.phone,
        role=Role.club_admin,
        is_active=False,  # opens after the platform admin approves the application
    )
    db.add(user)
    db.flush()
    db.add(ClubApplication(club_id=club.id, user_id=user.id, city=payload.city, sports=payload.sports, message=payload.message))
    db.commit()

    if mail.events_enabled():
        for admin_email in db.scalars(select(User.email).where(User.role == Role.super_admin, User.is_active.is_(True))):
            mail.queue(admin_email, f"Новая заявка на клуб: {club.name}", "Новая заявка на открытие клуба",
                       f"{payload.full_name} ({email}) хочет открыть клуб «{club.name}». Проверьте заявку в панели платформы.",
                       kind="club_application", cta_label="Открыть заявки", cta_path="/platform/clubs")
    return ClubApplicationSent(club=club.name, email=email)


@router.get("/me", response_model=UserRead)
def me(user: CurrentUser):
    return user


@router.patch("/me", response_model=UserRead)
def update_me(payload: ProfileUpdate, user: CurrentUser, db: DB):
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(user, key, value)
    db.commit()
    return user


@router.post("/change-password", status_code=204)
def change_password(payload: PasswordChange, user: CurrentUser, db: DB):
    if not verify_password(payload.current_password, user.hashed_password):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Текущий пароль указан неверно")
    user.hashed_password = hash_password(payload.new_password)
    db.commit()
