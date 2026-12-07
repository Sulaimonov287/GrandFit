"""
Dependencies: authentication, tenant resolution and role-based access control.

Every tenant-scoped endpoint receives a `Ctx` — the current user plus the club_id
that ALL queries must be filtered by. Super admins may act inside any club by
sending the `X-Club-Id` header.
"""

from dataclasses import dataclass
from typing import Annotated, Any, TypeVar

import jwt
from fastapi import Depends, Header, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import Base, get_db
from app.core.enums import ADMIN_ROLES, STAFF_ROLES, ClubStatus, Role
from app.core.security import decode_token
from app.models import User

oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.API_PREFIX}/auth/login")

DB = Annotated[Session, Depends(get_db)]
M = TypeVar("M", bound=Base)


def get_current_user(token: Annotated[str, Depends(oauth2_scheme)], db: DB) -> User:
    credentials_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Не удалось проверить учётные данные",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = decode_token(token)
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise credentials_error from None

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise credentials_error
    if user.role != Role.super_admin and user.club and user.club.status in (
        ClubStatus.suspended,
        ClubStatus.cancelled,
        ClubStatus.pending,
        ClubStatus.rejected,
    ):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Доступ клуба к платформе приостановлен")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_super_admin(user: CurrentUser) -> User:
    if user.role != Role.super_admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Требуются права администратора платформы")
    return user


SuperAdmin = Annotated[User, Depends(require_super_admin)]


@dataclass(frozen=True)
class Ctx:
    user: User
    club_id: int

    @property
    def role(self) -> Role:
        return self.user.role

    @property
    def is_admin(self) -> bool:
        return self.user.role in (*ADMIN_ROLES, Role.super_admin)

    @property
    def is_staff(self) -> bool:
        return self.user.role in (*STAFF_ROLES, Role.super_admin)


def tenant(*roles: Role):
    """Factory: dependency that resolves the tenant and enforces allowed roles."""

    def dependency(
        user: CurrentUser,
        x_club_id: Annotated[int | None, Header()] = None,
    ) -> Ctx:
        if user.role == Role.super_admin:
            if x_club_id is None:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, "Укажите заголовок X-Club-Id")
            return Ctx(user=user, club_id=x_club_id)
        if roles and user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Недостаточно прав")
        if user.club_id is None:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Пользователь не привязан к клубу")
        return Ctx(user=user, club_id=user.club_id)

    return dependency


OwnerCtx = Annotated[Ctx, Depends(tenant(Role.club_admin))]
AdminCtx = Annotated[Ctx, Depends(tenant(*ADMIN_ROLES))]
StaffCtx = Annotated[Ctx, Depends(tenant(*STAFF_ROLES))]
MemberCtx = Annotated[Ctx, Depends(tenant())]  # any authenticated club member


def get_owned(db: Session, model: type[M], obj_id: int | None, club_id: int, label: str = "Объект") -> M:
    """Fetch an object that must belong to the current tenant, else 404 (never leak foreign data)."""
    obj = db.get(model, obj_id) if obj_id is not None else None
    if obj is None or getattr(obj, "club_id", None) != club_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"{label} не найден")
    return obj


def ensure_fks(db: Session, club_id: int, data: dict[str, Any], fk_models: dict[str, type[Base]]) -> None:
    """Validate that every referenced foreign key in `data` belongs to the same tenant."""
    for field, model in fk_models.items():
        value = data.get(field)
        if value is not None:
            get_owned(db, model, value, club_id, label=f"{field}={value}")


def exists(db: Session, stmt) -> bool:
    return db.execute(select(stmt.exists())).scalar_one()
