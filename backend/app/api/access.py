"""Object-level access rules shared by routers."""

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import Ctx, get_owned
from app.core.enums import SELF_ATHLETE_ROLES, Role
from app.models import Athlete, parent_links


def athlete_ids_for_user(db: Session, ctx: Ctx) -> list[int] | None:
    """None = no restriction (staff). Otherwise the list of athletes the user may see."""
    if ctx.is_staff:
        return None
    if ctx.role in SELF_ATHLETE_ROLES:
        return list(db.scalars(select(Athlete.id).where(Athlete.user_id == ctx.user.id)))
    if ctx.role == Role.parent:
        return list(db.scalars(select(parent_links.c.athlete_id).where(parent_links.c.parent_user_id == ctx.user.id)))
    return []


def get_visible_athlete(db: Session, ctx: Ctx, athlete_id: int) -> Athlete:
    athlete = get_owned(db, Athlete, athlete_id, ctx.club_id, "Спортсмен")
    allowed = athlete_ids_for_user(db, ctx)
    if allowed is not None and athlete.id not in allowed:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Спортсмен не найден")
    return athlete


def require_staff(ctx: Ctx) -> None:
    if not ctx.is_staff:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Недостаточно прав")


def resolve_athlete(db: Session, ctx: Ctx, athlete_id: int | None) -> Athlete:
    """Athlete in scope: explicit id (checked), or the user's own / first child profile."""
    if athlete_id is None:
        allowed = athlete_ids_for_user(db, ctx)
        if not allowed:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Укажите athlete_id")
        athlete_id = allowed[0]
    return get_visible_athlete(db, ctx, athlete_id)
