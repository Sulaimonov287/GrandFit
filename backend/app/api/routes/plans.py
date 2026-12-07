"""Training programs and nutrition plans.

Staff create plans for any athlete of the club; athletes (and parents) may create
personal plans for themselves. Only staff or the plan author may edit/delete.
"""

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select

from app.api.access import athlete_ids_for_user, get_visible_athlete
from app.api.deps import DB, Ctx, MemberCtx, StaffCtx, get_owned
from app.models import Athlete, Group, NutritionPlan, TrainingPlan
from app.schemas.plans import (
    AssignGroupIn,
    NutritionPlanCreate,
    NutritionPlanRead,
    NutritionPlanUpdate,
    TrainingPlanCreate,
    TrainingPlanRead,
    TrainingPlanUpdate,
)
from app.services.notifications import notify

router = APIRouter(prefix="/plans", tags=["Training & nutrition plans"])

KINDS = {
    "training": (TrainingPlan, TrainingPlanCreate, TrainingPlanUpdate, TrainingPlanRead, "Программа тренировок"),
    "nutrition": (NutritionPlan, NutritionPlanCreate, NutritionPlanUpdate, NutritionPlanRead, "План питания"),
}


def _ensure_can_edit(ctx: Ctx, plan) -> None:
    if not ctx.is_staff and plan.author_id != ctx.user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Изменять план может тренер или автор")


def _notify_assigned(db: DB, ctx: Ctx, plan, label: str, athlete: Athlete) -> None:
    if ctx.is_staff:
        notify(
            db,
            club_id=ctx.club_id,
            athlete=athlete,
            kind="plan_assigned",
            title=f"Новый план: {plan.title}",
            body=f"{label} от {ctx.user.full_name}",
        )


def _register(kind: str) -> None:
    model, create_schema, update_schema, read_schema, label = KINDS[kind]
    base = f"/{kind}"

    @router.get(base, response_model=list[read_schema], name=f"list_{kind}")
    def list_plans(ctx: MemberCtx, db: DB, athlete_id: int | None = None, active_only: bool = False):
        stmt = select(model).where(model.club_id == ctx.club_id)
        allowed = athlete_ids_for_user(db, ctx)
        if allowed is not None:
            stmt = stmt.where(model.athlete_id.in_(allowed))
        if athlete_id:
            stmt = stmt.where(model.athlete_id == athlete_id)
        if active_only:
            stmt = stmt.where(model.is_active.is_(True))
        return db.scalars(stmt.order_by(model.is_active.desc(), model.created_at.desc())).all()

    @router.post(base, response_model=read_schema, status_code=201, name=f"create_{kind}")
    def create_plan(payload: create_schema, ctx: MemberCtx, db: DB):  # type: ignore[valid-type]
        athlete = get_visible_athlete(db, ctx, payload.athlete_id)
        plan = model(**payload.model_dump(), club_id=ctx.club_id, author_id=ctx.user.id)
        db.add(plan)
        _notify_assigned(db, ctx, plan, label, athlete)
        db.commit()
        db.refresh(plan)
        return plan

    @router.get(base + "/{plan_id}", response_model=read_schema, name=f"get_{kind}")
    def get_plan(plan_id: int, ctx: MemberCtx, db: DB):
        plan = get_owned(db, model, plan_id, ctx.club_id, label)
        get_visible_athlete(db, ctx, plan.athlete_id)
        return plan

    @router.patch(base + "/{plan_id}", response_model=read_schema, name=f"update_{kind}")
    def update_plan(plan_id: int, payload: update_schema, ctx: MemberCtx, db: DB):  # type: ignore[valid-type]
        plan = get_owned(db, model, plan_id, ctx.club_id, label)
        get_visible_athlete(db, ctx, plan.athlete_id)
        _ensure_can_edit(ctx, plan)
        for key, value in payload.model_dump(exclude_unset=True).items():
            setattr(plan, key, value)
        db.commit()
        db.refresh(plan)
        return plan

    @router.delete(base + "/{plan_id}", status_code=204, name=f"delete_{kind}")
    def delete_plan(plan_id: int, ctx: MemberCtx, db: DB):
        plan = get_owned(db, model, plan_id, ctx.club_id, label)
        get_visible_athlete(db, ctx, plan.athlete_id)
        _ensure_can_edit(ctx, plan)
        db.delete(plan)
        db.commit()

    @router.post(base + "/{plan_id}/assign-group", name=f"assign_{kind}", summary="Скопировать план всей группе")
    def assign_group(plan_id: int, payload: AssignGroupIn, ctx: StaffCtx, db: DB):
        src = get_owned(db, model, plan_id, ctx.club_id, label)
        group = get_owned(db, Group, payload.group_id, ctx.club_id, "Группа")
        fields = {c.name: getattr(src, c.name) for c in model.__table__.columns if c.name not in ("id", "created_at", "athlete_id", "author_id")}
        created = 0
        for member in group.members:
            if member.athlete_id == src.athlete_id:
                continue
            plan = model(**fields, athlete_id=member.athlete_id, author_id=ctx.user.id)
            db.add(plan)
            _notify_assigned(db, ctx, plan, label, member.athlete)
            created += 1
        db.commit()
        return {"created": created, "group": group.name}


for _kind in KINDS:
    _register(_kind)
