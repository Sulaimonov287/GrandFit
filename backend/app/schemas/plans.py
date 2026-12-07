import re
from datetime import date, datetime

from pydantic import Field, field_validator, model_validator

from app.core.enums import PersonalEventCategory
from app.schemas.common import Schema

_TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


# ---------------------------------------------------------------- training
class Exercise(Schema):
    name: str = Field(min_length=1, max_length=120)
    sets: int | None = Field(default=None, ge=1, le=100)
    reps: str | None = Field(default=None, max_length=40)  # "10", "8-12", "3 мин"
    weight: str | None = Field(default=None, max_length=40)  # "60 кг", "собств. вес"
    rest_sec: int | None = Field(default=None, ge=0, le=3600)
    notes: str | None = Field(default=None, max_length=300)


class PlanDay(Schema):
    weekday: int = Field(ge=0, le=6)
    title: str = Field(min_length=1, max_length=120)
    exercises: list[Exercise] = Field(default_factory=list, max_length=60)


class TrainingPlanBase(Schema):
    title: str = Field(min_length=2, max_length=160)
    goal: str | None = None
    level: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    is_active: bool = True
    notes: str | None = None
    days: list[PlanDay] = Field(default_factory=list, max_length=14)


class TrainingPlanCreate(TrainingPlanBase):
    athlete_id: int


class TrainingPlanUpdate(Schema):
    title: str | None = None
    goal: str | None = None
    level: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    is_active: bool | None = None
    notes: str | None = None
    days: list[PlanDay] | None = None


class AuthorBrief(Schema):
    id: int
    full_name: str
    role: str


class TrainingPlanRead(TrainingPlanBase):
    id: int
    athlete_id: int
    author: AuthorBrief | None = None
    created_at: datetime


# ---------------------------------------------------------------- nutrition
class FoodItem(Schema):
    food: str = Field(min_length=1, max_length=120)
    grams: float | None = Field(default=None, ge=0)
    kcal: float | None = Field(default=None, ge=0)
    protein: float | None = Field(default=None, ge=0)
    fat: float | None = Field(default=None, ge=0)
    carbs: float | None = Field(default=None, ge=0)


class Meal(Schema):
    name: str = Field(min_length=1, max_length=80)
    time: str | None = None
    items: list[FoodItem] = Field(default_factory=list, max_length=40)

    @field_validator("time")
    @classmethod
    def _time(cls, v):
        if v and not _TIME_RE.match(v):
            raise ValueError("time must be HH:MM")
        return v or None


class NutritionPlanBase(Schema):
    title: str = Field(min_length=2, max_length=160)
    goal: str | None = None
    calories: int | None = Field(default=None, ge=0, le=20000)
    protein: int | None = Field(default=None, ge=0)
    fat: int | None = Field(default=None, ge=0)
    carbs: int | None = Field(default=None, ge=0)
    water_ml: int | None = Field(default=None, ge=0, le=20000)
    is_active: bool = True
    notes: str | None = None
    meals: list[Meal] = Field(default_factory=list, max_length=12)


class NutritionPlanCreate(NutritionPlanBase):
    athlete_id: int


class NutritionPlanUpdate(Schema):
    title: str | None = None
    goal: str | None = None
    calories: int | None = None
    protein: int | None = None
    fat: int | None = None
    carbs: int | None = None
    water_ml: int | None = None
    is_active: bool | None = None
    notes: str | None = None
    meals: list[Meal] | None = None


class NutritionPlanRead(NutritionPlanBase):
    id: int
    athlete_id: int
    author: AuthorBrief | None = None
    created_at: datetime


class AssignGroupIn(Schema):
    group_id: int


# ---------------------------------------------------------------- planner
class PersonalEventBase(Schema):
    title: str = Field(min_length=1, max_length=160)
    category: PersonalEventCategory = PersonalEventCategory.other
    start_at: datetime
    end_at: datetime
    done: bool = False
    note: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def _check(self):
        if self.end_at <= self.start_at:
            raise ValueError("end_at must be after start_at")
        return self


class PersonalEventCreate(PersonalEventBase):
    athlete_id: int | None = None


class PersonalEventUpdate(Schema):
    title: str | None = None
    category: PersonalEventCategory | None = None
    start_at: datetime | None = None
    end_at: datetime | None = None
    done: bool | None = None
    note: str | None = None


class PersonalEventRead(PersonalEventBase):
    id: int
    athlete_id: int


class DailyLogIn(Schema):
    athlete_id: int | None = None
    log_date: date
    water_ml: int | None = Field(default=None, ge=0, le=20000)
    sleep_hours: float | None = Field(default=None, ge=0, le=24)
    mood: int | None = Field(default=None, ge=1, le=5)
    weight: float | None = Field(default=None, ge=0, le=500)
    note: str | None = Field(default=None, max_length=2000)
    completed: list[str] | None = Field(default=None, max_length=500)


class DailyLogRead(Schema):
    log_date: date
    water_ml: int = 0
    sleep_hours: float | None = None
    mood: int | None = None
    weight: float | None = None
    note: str | None = None
    completed: list[str] = []
