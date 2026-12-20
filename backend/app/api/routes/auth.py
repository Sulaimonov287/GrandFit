import re
import secrets
from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import EmailStr, Field

from app.schemas.common import Schema
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.core.enums import ClubStatus, Role
from app.core.security import create_access_token, hash_password, verify_password
from app.core.enums import ApplicationStatus
from app.models import Athlete, Branch, Club, ClubApplication, CoachApplication, SaasPlan, User
from app.models.base import now_local
from app.schemas.auth import ClubApplicationSent, PasswordChange, ProfileUpdate, RegisterClubIn, RegisterHomeIn, TokenResponse, UserRead
from app.core.config import settings
from app.services import email as mail
from app.services import google_auth
from app.services import verification
from app.services.home import get_home_club
from app.services.preferences import EMAIL_CATEGORIES, email_prefs, set_email_prefs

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
    _ensure_can_login(db, user)
    user.last_login_at = now_local()
    db.commit()
    return _token_response(user)


def _ensure_can_login(db: DB, user: User) -> None:
    """Same rules for every way in (password, Google): pending/rejected applications, disabled users, suspended clubs."""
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


class GoogleIn(Schema):
    credential: str = Field(min_length=20, max_length=5000)


@router.get("/providers", summary="Какие способы входа включены (кнопка Google и т.д.)")
def providers():
    return {"google_client_id": settings.GOOGLE_CLIENT_ID or None}


@router.post("/google", response_model=TokenResponse, summary="Вход через Google: существующий аккаунт или новый «Тренируюсь дома»")
def login_google(payload: GoogleIn, db: DB):
    try:
        claims = google_auth.verify_id_token(payload.credential)
    except google_auth.GoogleTokenError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, str(exc)) from exc
    email = claims["email"].strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        # no account yet: open a «Тренируюсь дома» one, like the registration form does
        home = get_home_club(db)
        name = (claims.get("name") or email.split("@")[0]).strip()[:160]
        user = User(
            club_id=home.id, email=email, full_name=name, role=Role.home_athlete,
            hashed_password=hash_password(secrets.token_urlsafe(32)),  # signs in with Google; can set a password later
            email_verified_at=now_local(),
        )
        db.add(user)
        db.flush()
        db.add(Athlete(club_id=home.id, user_id=user.id, full_name=name, email=email))
    else:
        _ensure_can_login(db, user)
        if user.email_verified_at is None:  # Google has confirmed the address
            user.email_verified_at = now_local()
    user.last_login_at = now_local()
    db.commit()
    db.refresh(user)
    return _token_response(user)


@router.post("/register-home", response_model=TokenResponse, status_code=201,
             summary="Регистрация «Тренируюсь дома»: свой аккаунт без клуба, вход сразу")
def register_home(payload: RegisterHomeIn, db: DB):
    email = payload.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Пользователь с таким email уже существует")
    verified_at = _confirm_registration_code(db, email, payload.email_code)
    home = get_home_club(db)
    user = User(
        club_id=home.id,
        email=email,
        hashed_password=hash_password(payload.password),
        full_name=payload.full_name,
        phone=payload.phone,
        role=Role.home_athlete,
        email_verified_at=verified_at,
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
    verified_at = _confirm_registration_code(db, email, payload.email_code)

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
        email_verified_at=verified_at,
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


# ---------------------------------------------------------------- email confirmation
class CodeIn(Schema):
    code: str = Field(min_length=4, max_length=12)


class ChangeEmailIn(Schema):
    new_email: EmailStr
    password: str


class PrefsIn(Schema):
    email: dict[str, bool]


class EmailIn(Schema):
    email: str = Field(max_length=200)


def _code_error(exc: verification.CodeError) -> HTTPException:
    headers = {"Retry-After": str(exc.retry_after)} if exc.retry_after else None
    return HTTPException(exc.status, str(exc), headers=headers)


def _confirm_registration_code(db: DB, email: str, code: str | None):
    try:
        return verification.confirm_registration(db, email, code)
    except verification.CodeError as exc:
        raise _code_error(exc) from exc


def _client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@router.post("/register/check-email", summary="Проверить адрес сразу при вводе: формат, домен, не занят ли")
def register_check_email(payload: EmailIn, db: DB):
    try:
        email = verification.check_address(payload.email)
    except verification.CodeError as exc:
        raise _code_error(exc) from exc
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Пользователь с таким email уже существует — войдите")
    return {"email": email, "ok": True, "code_required": verification.codes_enabled()}


@router.get("/register/config", summary="Нужен ли при регистрации код из письма")
def register_config():
    return {"email_code_required": verification.codes_enabled()}


@router.post("/register/send-code", summary="Регистрация: отправить код на почту (без кода аккаунт не создаётся)")
def register_send_code(payload: EmailIn, request: Request, db: DB):
    try:
        email = verification.check_address(payload.email)
        if db.scalar(select(User.id).where(User.email == email)):
            raise HTTPException(status.HTTP_409_CONFLICT, "Пользователь с таким email уже существует — войдите")
        sent = verification.send_code(db, None, purpose="register", email=email, ip=_client_ip(request))
    except verification.CodeError as exc:
        raise _code_error(exc) from exc
    return sent.__dict__


@router.get("/email", summary="Статус почты: подтверждена ли, можно ли запросить код")
def email_status(user: CurrentUser, db: DB):
    ago = verification.last_sent_ago(db, user)
    wait = max(0, int(verification.RESEND_AFTER.total_seconds() - ago) + 1) if ago is not None and ago < verification.RESEND_AFTER.total_seconds() else 0
    return {
        "email": user.email,
        "masked": verification.mask(user.email),
        "verified": user.email_verified,
        "verified_at": user.email_verified_at,
        "resend_in": wait,
        "code_sent_recently": ago is not None and ago < verification.CODE_TTL.total_seconds(),
        "mail_ready": verification.codes_enabled(),
    }


@router.post("/email/send-code", summary="Отправить код подтверждения на почту")
def email_send_code(user: CurrentUser, request: Request, db: DB):
    if user.email_verified:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Почта уже подтверждена")
    try:
        sent = verification.send_code(db, user, ip=_client_ip(request))
    except verification.CodeError as exc:
        raise _code_error(exc) from exc
    return sent.__dict__


@router.post("/email/verify", response_model=UserRead, summary="Подтвердить почту кодом из письма")
def email_verify(payload: CodeIn, user: CurrentUser, db: DB):
    try:
        row = verification.check_code(db, user, payload.code)
    except verification.CodeError as exc:
        raise _code_error(exc) from exc
    if row.purpose == "change":
        if db.scalar(select(User.id).where(User.email == row.email, User.id != user.id)):
            db.commit()
            raise HTTPException(status.HTTP_409_CONFLICT, "Этот email уже занят другим аккаунтом")
        user.email = row.email
    user.email_verified_at = now_local()
    db.commit()
    db.refresh(user)
    return user


@router.post("/email/change", summary="Сменить почту: код уходит на новый адрес")
def email_change(payload: ChangeEmailIn, user: CurrentUser, request: Request, db: DB):
    if not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Пароль указан неверно")
    new_email = payload.new_email.lower()
    if new_email == user.email:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Это ваш текущий адрес")
    if db.scalar(select(User.id).where(User.email == new_email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Этот email уже занят другим аккаунтом")
    try:
        sent = verification.send_code(db, user, purpose="change", email=new_email, ip=_client_ip(request))
    except verification.CodeError as exc:
        raise _code_error(exc) from exc
    return sent.__dict__


@router.get("/notification-prefs", summary="Какие уведомления присылать на почту")
def get_prefs(user: CurrentUser):
    current = email_prefs(user)
    return {
        "email_verified": user.email_verified,
        "categories": [
            {"key": key, "title": title, "description": desc, "email": current[key]}
            for key, (title, desc, _) in EMAIL_CATEGORIES.items()
        ],
    }


@router.put("/notification-prefs", summary="Сохранить настройки уведомлений")
def put_prefs(payload: PrefsIn, user: CurrentUser, db: DB):
    set_email_prefs(user, payload.email)
    db.commit()
    return get_prefs(user)
