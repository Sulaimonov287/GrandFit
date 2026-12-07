"""
AI coach — training programs and nutrition plans generated on request.

- Athletes/parents: a plan for themselves (their own athlete profiles only).
- Coaches/admins: a plan or a single-day workout («день ног», «ОФП» …) for any athlete
  of the club, or for a whole group.
Generation returns a draft; nothing is stored until the user presses «Сохранить».
"""

import time
from collections import defaultdict, deque
from datetime import date

from fastapi import APIRouter, HTTPException, status
from pydantic import Field
from sqlalchemy import select

from app.api.access import athlete_ids_for_user, get_visible_athlete
from app.api.deps import DB, Ctx, MemberCtx, get_owned
from app.core.config import settings
from app.core.enums import Role
from app.models import Athlete, Group, NutritionPlan, TrainingPlan
from app.models.wellness import DailyLog
from app.schemas.common import Schema
from app.schemas.plans import NutritionPlanBase, TrainingPlanBase
from app.services import ai_coach
from app.services.assistant.agent import ROLE_NAMES, is_configured
from app.services.notifications import notify

router = APIRouter(prefix="/ai-coach", tags=["AI coach"])

RATE_LIMIT = (20, 600)  # 20 generations per 10 minutes per user (separate from the chat assistant)
_recent: dict[int, deque] = defaultdict(deque)


def _rate_ok(user_id: int) -> bool:
    limit, window = RATE_LIMIT
    q, now = _recent[user_id], time.monotonic()
    while q and now - q[0] > window:
        q.popleft()
    if len(q) >= limit:
        return False
    q.append(now)
    return True


def _age(birth: date | None) -> int | None:
    if not birth:
        return None
    today = date.today()
    return today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day))


def _default_athlete(db: DB, ctx: Ctx) -> Athlete | None:
    allowed = athlete_ids_for_user(db, ctx)
    if allowed:
        return db.get(Athlete, allowed[0])
    return None


@router.get("/status")
def coach_status(ctx: MemberCtx):
    ai = is_configured()
    return {"ai": ai, "engine": f"Claude ({settings.AI_MODEL})" if ai else "Алгоритм GrandFit", "is_staff": ctx.is_staff}


@router.get("/profile")
def athlete_profile(ctx: MemberCtx, db: DB, athlete_id: int | None = None):
    """Defaults for the form: sex, age, the latest weight from «Мой день»."""
    athlete = get_visible_athlete(db, ctx, athlete_id) if athlete_id else _default_athlete(db, ctx)
    if athlete is None:
        return None
    weight = db.scalar(
        select(DailyLog.weight)
        .where(DailyLog.athlete_id == athlete.id, DailyLog.weight.is_not(None))
        .order_by(DailyLog.log_date.desc())
        .limit(1)
    )
    return {
        "athlete_id": athlete.id,
        "full_name": athlete.full_name,
        "sex": athlete.gender.value if athlete.gender else None,
        "age": _age(athlete.birth_date),
        "weight_kg": weight,
        "goal_text": athlete.goal,
    }


@router.post("/generate", response_model=ai_coach.AiPlanResult)
def generate(payload: ai_coach.AiPlanRequest, ctx: MemberCtx, db: DB):
    athlete = None
    if payload.athlete_id:
        athlete = get_visible_athlete(db, ctx, payload.athlete_id)
    elif not ctx.is_staff:
        athlete = _default_athlete(db, ctx)
        if athlete is None:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Профиль спортсмена не найден")
        payload.athlete_id = athlete.id
    if not _rate_ok(ctx.user.id):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Слишком много запросов. Попробуйте через несколько минут.")
    return ai_coach.generate(payload, athlete_name=athlete.full_name if athlete else None, author_role=ROLE_NAMES.get(ctx.user.role, str(ctx.user.role)))


class SaveIn(Schema):
    athlete_id: int | None = None
    group_id: int | None = None
    training: TrainingPlanBase | None = None
    nutrition: NutritionPlanBase | None = None
    deactivate_old: bool = Field(default=False, description="Сделать прежние активные планы неактивными")


@router.post("/save")
def save(payload: SaveIn, ctx: MemberCtx, db: DB):
    if not payload.training and not payload.nutrition:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Нечего сохранять")
    targets: list[Athlete] = []
    group_name = None
    if payload.group_id:
        if not ctx.is_staff:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Назначать план группе может только тренер")
        group = get_owned(db, Group, payload.group_id, ctx.club_id, "Группа")
        group_name = group.name
        targets = [m.athlete for m in group.members]
        if not targets:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "В группе нет спортсменов")
    else:
        athlete = get_visible_athlete(db, ctx, payload.athlete_id) if payload.athlete_id else _default_athlete(db, ctx)
        if athlete is None:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Выберите спортсмена или группу")
        targets = [athlete]

    created = {"training": [], "nutrition": []}
    for kind, model, plan, label in (
        ("training", TrainingPlan, payload.training, "Программа тренировок"),
        ("nutrition", NutritionPlan, payload.nutrition, "План питания"),
    ):
        if plan is None:
            continue
        data = plan.model_dump(mode="json")
        for start in ("start_date", "end_date"):
            if data.get(start):
                data[start] = date.fromisoformat(data[start])
        for athlete in targets:
            if payload.deactivate_old:
                for old in db.scalars(select(model).where(model.athlete_id == athlete.id, model.is_active.is_(True))):
                    old.is_active = False
            obj = model(**data, club_id=ctx.club_id, athlete_id=athlete.id, author_id=ctx.user.id)
            db.add(obj)
            db.flush()
            created[kind].append(obj.id)
            if ctx.user.role not in (Role.athlete, Role.parent):
                notify(db, club_id=ctx.club_id, athlete=athlete, kind="plan_assigned", title=f"Новый план: {obj.title}", body=f"{label} от {ctx.user.full_name}")
    db.commit()
    return {"created": created, "athletes": len(targets), "group": group_name}
