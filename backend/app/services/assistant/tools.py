"""
Tools the AI assistant can call. Every handler runs AS the signed-in user (same `Ctx`
and the same permission checks as the REST API), so the model can never see or change
more than the user could by clicking through the app.

Each tool = pydantic input model (validated server-side — eager input streaming means the
API does not validate tool input for us) + handler(db, ctx, args) -> JSON-serializable dict.
"""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from typing import Any, Literal

from fastapi import HTTPException
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.access import athlete_ids_for_user, resolve_athlete
from app.api.deps import Ctx
from app.core.enums import AthleteStatus, PersonalEventCategory, Role, SessionStatus, SubscriptionStatus
from app.models import (
    Athlete,
    Branch,
    Club,
    Coach,
    DailyLog,
    Group,
    GroupMember,
    Hall,
    NutritionPlan,
    PersonalEvent,
    SportDirection,
    Subscription,
    Tariff,
    TrainingPlan,
    TrainingSession,
)


class ToolError(Exception):
    """A user-facing problem (no access, bad input) returned to the model as is_error."""


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    input_model: type[BaseModel]
    handler: Callable[[Session, Ctx, Any], dict]
    label: str  # shown in the UI while the tool runs
    roles: frozenset[Role] | None = None  # None = every role

    def schema(self) -> dict:
        return {
            "name": self.name,
            "description": self.description,
            "input_schema": _clean_schema(self.input_model.model_json_schema()),
            # streamed request: inputs arrive as generated; we validate them ourselves
            "eager_input_streaming": True,
        }


def _clean_schema(node: Any) -> Any:
    if isinstance(node, dict):
        return {k: _clean_schema(v) for k, v in node.items() if k not in ("title",)}
    if isinstance(node, list):
        return [_clean_schema(v) for v in node]
    return node


MEMBERS = frozenset({Role.athlete, Role.parent, Role.home_athlete})
STAFF = frozenset({Role.club_admin, Role.manager, Role.coach})
ADMINS = frozenset({Role.club_admin, Role.manager})


def _member_athlete(db: Session, ctx: Ctx, athlete_id: int | None) -> Athlete:
    try:
        return resolve_athlete(db, ctx, athlete_id)
    except HTTPException as exc:
        raise ToolError(str(exc.detail)) from None


def _session_view(s: TrainingSession, names: dict) -> dict:
    return {
        "title": s.title,
        "date": s.start_at.strftime("%Y-%m-%d"),
        "weekday": ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"][s.start_at.weekday()],
        "start": s.start_at.strftime("%H:%M"),
        "end": s.end_at.strftime("%H:%M"),
        "coach": names["coach"].get(s.coach_id),
        "hall": names["hall"].get(s.hall_id),
        "direction": names["dir"].get(s.direction_id),
        "status": s.status.value,
    }


def _names(db: Session, club_id: int) -> dict:
    return {
        "coach": dict(db.execute(select(Coach.id, Coach.full_name).where(Coach.club_id == club_id)).all()),
        "hall": dict(db.execute(select(Hall.id, Hall.name).where(Hall.club_id == club_id)).all()),
        "dir": dict(db.execute(select(SportDirection.id, SportDirection.name).where(SportDirection.club_id == club_id)).all()),
    }


# ---------------------------------------------------------------- inputs
class NoInput(BaseModel):
    pass


class AthleteRef(BaseModel):
    athlete_id: int | None = Field(None, description="ID ребёнка — только для родителя с несколькими детьми; иначе не указывать")


class ScheduleInput(BaseModel):
    days: int = Field(7, ge=1, le=21, description="Сколько дней вперёд показать, начиная с сегодня")


class DayInput(AthleteRef):
    day: date | None = Field(None, description="Дата YYYY-MM-DD; по умолчанию сегодня")


class AddFoodInput(AthleteRef):
    food: str = Field(min_length=1, max_length=120, description="Продукт или блюдо, например «Гречка с курицей»")
    meal_name: str = Field("Перекус", max_length=80, description="Приём пищи: Завтрак, Обед, Ужин, Перекус…")
    meal_time: str | None = Field(None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$", description="Время приёма пищи HH:MM, если известно")
    grams: float | None = Field(None, ge=0, le=5000)
    kcal: float | None = Field(None, ge=0, le=10000, description="Калории; если пользователь не знает — оцени типичное значение")
    protein: float | None = Field(None, ge=0, le=1000)
    fat: float | None = Field(None, ge=0, le=1000)
    carbs: float | None = Field(None, ge=0, le=1000)


class AddEventInput(AthleteRef):
    title: str = Field(min_length=1, max_length=160)
    category: Literal["workout", "meal", "sleep", "study", "work", "recovery", "other"] = Field(
        "other", description="Тип: workout — тренировка, meal — еда, sleep — сон, study — учёба, work — работа, recovery — восстановление, other — другое"
    )
    day: date = Field(description="Дата YYYY-MM-DD")
    start_time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$", description="HH:MM")
    end_time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$", description="HH:MM")
    note: str | None = Field(None, max_length=300)


class DailyLogInput(AthleteRef):
    day: date | None = Field(None, description="По умолчанию сегодня")
    add_water_ml: int | None = Field(None, ge=0, le=5000, description="Сколько воды ДОБАВИТЬ к уже выпитому, мл (стакан ≈ 250)")
    sleep_hours: float | None = Field(None, ge=0, le=24)
    mood: int | None = Field(None, ge=1, le=5, description="1 — плохо … 5 — отлично")
    weight: float | None = Field(None, ge=0, le=500, description="Вес, кг")


class SearchInput(BaseModel):
    query: str = Field(min_length=1, max_length=80, description="Имя или телефон спортсмена")


# ---------------------------------------------------------------- handlers: everyone
def get_my_profile(db: Session, ctx: Ctx, _: NoInput) -> dict:
    u = ctx.user
    out = {"full_name": u.full_name, "role": u.role.value, "email": u.email, "phone": u.phone, "club": u.club.name if u.club else None}
    if u.role == Role.coach:
        coach = db.scalar(select(Coach).where(Coach.user_id == u.id))
        if coach:
            groups = db.scalars(select(Group).where(Group.coach_id == coach.id)).all()
            out["coach"] = {"specialization": coach.specialization, "groups": [{"name": g.name, "members": len(g.members), "capacity": g.capacity} for g in groups]}
    if u.role in MEMBERS:
        ids = athlete_ids_for_user(db, ctx) or []
        out["athletes"] = [a.full_name for a in db.scalars(select(Athlete).where(Athlete.id.in_(ids)))]
    return out


def get_club_info(db: Session, ctx: Ctx, _: NoInput) -> dict:
    club = db.get(Club, ctx.club_id)
    coaches = db.scalars(select(Coach).where(Coach.club_id == ctx.club_id, Coach.is_active.is_(True)).order_by(Coach.full_name)).all()
    return {
        "name": club.name,
        "description": club.description,
        "phone": club.phone,
        "email": club.email,
        "website": club.website,
        "currency": club.currency,
        "branches": [
            {"name": b.name, "address": b.address, "phone": b.phone, "hours": b.opening_hours}
            for b in db.scalars(select(Branch).where(Branch.club_id == ctx.club_id, Branch.is_active.is_(True)))
        ],
        "directions": [d.name for d in db.scalars(select(SportDirection).where(SportDirection.club_id == ctx.club_id, SportDirection.is_active.is_(True)))],
        "coaches": [
            {"name": c.full_name, "specialization": c.specialization, "experience_years": c.experience_years, "directions": [d.name for d in c.directions]}
            for c in coaches
        ],
        "tariffs": [
            {"name": t.name, "price": float(t.price), "days": t.duration_days, "visits": t.visits_count, "freeze_days": t.freeze_days_allowed}
            for t in db.scalars(select(Tariff).where(Tariff.club_id == ctx.club_id, Tariff.is_active.is_(True)).order_by(Tariff.price))
        ],
    }


def get_my_schedule(db: Session, ctx: Ctx, args: ScheduleInput) -> dict:
    start = datetime.combine(date.today(), time.min)
    stmt = select(TrainingSession).where(
        TrainingSession.club_id == ctx.club_id,
        TrainingSession.status != SessionStatus.cancelled,
        TrainingSession.start_at >= datetime.now() - timedelta(hours=2),
        TrainingSession.start_at < start + timedelta(days=args.days),
    )
    scope = "весь клуб"
    if ctx.role == Role.coach:
        coach_id = db.scalar(select(Coach.id).where(Coach.user_id == ctx.user.id))
        stmt, scope = stmt.where(TrainingSession.coach_id == coach_id), "мои занятия как тренера"
    elif ctx.role in MEMBERS:
        ids = athlete_ids_for_user(db, ctx) or []
        groups = select(GroupMember.group_id).where(GroupMember.athlete_id.in_(ids))
        stmt, scope = stmt.where(TrainingSession.group_id.in_(groups)), "занятия моих групп"
    sessions = db.scalars(stmt.order_by(TrainingSession.start_at).limit(40)).all()
    names = _names(db, ctx.club_id)
    return {"scope": scope, "sessions": [_session_view(s, names) for s in sessions]}


# ---------------------------------------------------------------- handlers: athlete / parent
def get_my_athlete_overview(db: Session, ctx: Ctx, args: AthleteRef) -> dict:
    from app.api.routes.portal import _athlete_overview

    athlete = _member_athlete(db, ctx, args.athlete_id)
    data = jsonable_encoder(_athlete_overview(db, athlete))
    groups = db.scalars(select(Group).join(GroupMember).where(GroupMember.athlete_id == athlete.id)).all()
    names = _names(db, ctx.club_id)
    return {
        "athlete": athlete.full_name,
        "groups": [{"name": g.name, "coach": names["coach"].get(g.coach_id)} for g in groups],
        "subscriptions": [
            {k: s[k] for k in ("status", "start_date", "end_date", "visits_left", "visits_total", "price", "debt")} | {"tariff": s["tariff"]["name"]}
            for s in data["subscriptions"]
        ],
        "visits_this_month": data["visits_this_month"],
        "visits_total": data["visits_total"],
        "debt": data["debt"],
    }


def get_my_plans(db: Session, ctx: Ctx, args: AthleteRef) -> dict:
    athlete = _member_athlete(db, ctx, args.athlete_id)
    training = db.scalars(select(TrainingPlan).where(TrainingPlan.athlete_id == athlete.id, TrainingPlan.is_active.is_(True))).all()
    nutrition = db.scalars(select(NutritionPlan).where(NutritionPlan.athlete_id == athlete.id, NutritionPlan.is_active.is_(True))).all()
    return {
        "athlete": athlete.full_name,
        "training_plans": [{"title": p.title, "goal": p.goal, "author": p.author.full_name if p.author else None, "days": p.days} for p in training],
        "nutrition_plans": [
            {"title": p.title, "calories": p.calories, "protein": p.protein, "fat": p.fat, "carbs": p.carbs, "water_ml": p.water_ml,
             "author": p.author.full_name if p.author else None, "own_plan": p.author_id == ctx.user.id, "meals": p.meals}
            for p in nutrition
        ],
    }


def get_my_day(db: Session, ctx: Ctx, args: DayInput) -> dict:
    from app.api.routes.myday import my_day

    _member_athlete(db, ctx, args.athlete_id)
    try:
        return jsonable_encoder(my_day(ctx=ctx, db=db, day=args.day or date.today(), athlete_id=args.athlete_id))
    except HTTPException as exc:
        raise ToolError(str(exc.detail)) from None


def add_food_to_my_ration(db: Session, ctx: Ctx, args: AddFoodInput) -> dict:
    """Adds a food to the user's OWN nutrition plan (plans written by the coach stay untouched)."""
    athlete = _member_athlete(db, ctx, args.athlete_id)
    plan = db.scalar(
        select(NutritionPlan).where(
            NutritionPlan.athlete_id == athlete.id, NutritionPlan.author_id == ctx.user.id, NutritionPlan.is_active.is_(True)
        )
    )
    created = plan is None
    if created:
        plan = NutritionPlan(club_id=ctx.club_id, athlete_id=athlete.id, author_id=ctx.user.id, title="Мой рацион (личный)",
                             goal="Мои дополнения к питанию", meals=[])
        db.add(plan)
    meals = [dict(m) for m in (plan.meals or [])]
    meal = next((m for m in meals if m["name"].lower() == args.meal_name.lower()), None)
    if meal is None:
        meal = {"name": args.meal_name, "time": args.meal_time, "items": []}
        meals.append(meal)
    elif args.meal_time and not meal.get("time"):
        meal["time"] = args.meal_time
    item = {"food": args.food, "grams": args.grams, "kcal": args.kcal, "protein": args.protein, "fat": args.fat, "carbs": args.carbs}
    meal["items"] = [*meal.get("items", []), item]
    meals.sort(key=lambda m: m.get("time") or "99:99")
    plan.meals = meals  # reassign so the JSON column is marked dirty
    db.commit()
    return {"ok": True, "plan": plan.title, "plan_created": created, "meal": meal["name"], "added": item, "page": "/my-plans"}


def add_my_event(db: Session, ctx: Ctx, args: AddEventInput) -> dict:
    athlete = _member_athlete(db, ctx, args.athlete_id)
    start = datetime.combine(args.day, time.fromisoformat(args.start_time))
    end = datetime.combine(args.day, time.fromisoformat(args.end_time))
    if end <= start:
        raise ToolError("Время окончания должно быть позже начала")
    event = PersonalEvent(club_id=ctx.club_id, athlete_id=athlete.id, title=args.title, category=PersonalEventCategory(args.category),
                          start_at=start, end_at=end, note=args.note)
    db.add(event)
    db.commit()
    return {"ok": True, "event": args.title, "day": args.day.isoformat(), "time": f"{args.start_time}–{args.end_time}", "page": "/my-day"}


def update_my_daily_log(db: Session, ctx: Ctx, args: DailyLogInput) -> dict:
    athlete = _member_athlete(db, ctx, args.athlete_id)
    day = args.day or date.today()
    log = db.scalar(select(DailyLog).where(DailyLog.athlete_id == athlete.id, DailyLog.log_date == day))
    if log is None:
        log = DailyLog(club_id=ctx.club_id, athlete_id=athlete.id, log_date=day, completed=[], water_ml=0)
        db.add(log)
    if args.add_water_ml:
        log.water_ml = (log.water_ml or 0) + args.add_water_ml
    for field in ("sleep_hours", "mood", "weight"):
        value = getattr(args, field)
        if value is not None:
            setattr(log, field, value)
    db.commit()
    return {"ok": True, "day": day.isoformat(), "water_ml": log.water_ml, "sleep_hours": log.sleep_hours, "mood": log.mood, "weight": log.weight, "page": "/my-day"}


# ---------------------------------------------------------------- handlers: staff
def search_athletes(db: Session, ctx: Ctx, args: SearchInput) -> dict:
    stmt = select(Athlete).where(
        Athlete.club_id == ctx.club_id,
        Athlete.status == AthleteStatus.active,
        or_(Athlete.full_name.ilike(f"%{args.query}%"), Athlete.phone.ilike(f"%{args.query}%")),
    )
    if ctx.role == Role.coach:  # same scope as the athletes page
        coach_id = db.scalar(select(Coach.id).where(Coach.user_id == ctx.user.id))
        stmt = stmt.where(Athlete.id.in_(select(GroupMember.athlete_id).join(Group).where(Group.coach_id == coach_id)))
    out = []
    for a in db.scalars(stmt.order_by(Athlete.full_name).limit(8)):
        sub = db.scalar(
            select(Subscription).where(Subscription.athlete_id == a.id, Subscription.status.in_([SubscriptionStatus.active, SubscriptionStatus.frozen]))
            .order_by(Subscription.end_date.desc())
        )
        groups = [g for (g,) in db.execute(select(Group.name).join(GroupMember).where(GroupMember.athlete_id == a.id))]
        out.append({
            "id": a.id, "full_name": a.full_name, "phone": a.phone, "groups": groups, "has_account": a.user_id is not None,
            "subscription": {"tariff": sub.tariff.name, "end_date": sub.end_date.isoformat(), "visits_left": sub.visits_left, "debt": float(sub.debt)} if sub else None,
            "page": f"/athletes/{a.id}",
        })
    return {"results": out, "count": len(out)}


def get_club_summary(db: Session, ctx: Ctx, _: NoInput) -> dict:
    from app.api.routes.dashboard import dashboard

    data = jsonable_encoder(dashboard(ctx=ctx, db=db))
    return {
        "kpi": data["kpi"],
        "sessions_today": [{"title": s["title"], "start": s["start_at"][11:16]} for s in data["today_sessions"]],
        "expiring_subscriptions": [{"athlete": s["athlete"]["full_name"], "tariff": s["tariff"]["name"], "end_date": s["end_date"]} for s in data["expiring_subscriptions"]],
    }


TOOLS: list[Tool] = [
    Tool("get_my_profile", "Кто я: имя, роль, клуб; для тренера — его группы, для родителя — его дети.", NoInput, get_my_profile, "Смотрю ваш профиль"),
    Tool("get_club_info", "Информация о клубе: контакты, филиалы с адресами и часами работы, направления, тренеры, тарифы и цены.", NoInput, get_club_info, "Смотрю информацию о клубе"),
    Tool("get_my_schedule", "Ближайшие тренировки пользователя: для спортсмена/родителя — занятия их групп, для тренера — его занятия, для администрации — весь клуб.", ScheduleInput, get_my_schedule, "Смотрю расписание"),
    Tool("get_my_athlete_overview", "Для спортсмена/родителя: абонементы (сколько занятий осталось, до какого числа, долг), группы и тренеры, посещения.", AthleteRef, get_my_athlete_overview, "Смотрю абонемент и группы", MEMBERS),
    Tool("get_my_plans", "Для спортсмена/родителя: активные программы тренировок и рационы питания (с КБЖУ и приёмами пищи).", AthleteRef, get_my_plans, "Смотрю планы тренировок и питания", MEMBERS),
    Tool("get_my_day", "Для спортсмена/родителя: всё на конкретный день — тренировки клуба, личные дела, упражнения и питание по плану, вода/сон/настроение.", DayInput, get_my_day, "Смотрю «Мой день»", MEMBERS),
    Tool("add_food_to_my_ration", "Добавить продукт/блюдо в ЛИЧНЫЙ рацион пользователя (план тренера не меняется). Если КБЖУ неизвестны — оцени типичные значения и скажи, что они примерные.", AddFoodInput, add_food_to_my_ration, "Добавляю в рацион", MEMBERS),
    Tool("add_my_event", "Добавить личное дело в планер «Мой день» (учёба, сон, восстановление, своя тренировка…).", AddEventInput, add_my_event, "Добавляю в «Мой день»", MEMBERS),
    Tool("update_my_daily_log", "Записать в дневник самочувствия: выпитую воду (добавить мл), сон, настроение 1–5, вес.", DailyLogInput, update_my_daily_log, "Обновляю дневник", MEMBERS),
    Tool("search_athletes", "Для тренера/администрации: найти спортсмена по имени или телефону — группы, абонемент, остаток занятий, долг, ссылка на карточку.", SearchInput, search_athletes, "Ищу спортсмена", STAFF),
    Tool("get_club_summary", "Для администрации: ключевые цифры клуба — выручка, активные спортсмены и абонементы, долги, занятия сегодня, истекающие абонементы.", NoInput, get_club_summary, "Смотрю показатели клуба", ADMINS),
]
TOOLS_BY_NAME = {t.name: t for t in TOOLS}


def tools_for(role: Role) -> list[Tool]:
    """Stable order (deterministic tool list = cache-friendly prefix per role)."""
    return [t for t in TOOLS if t.roles is None or role in t.roles]
