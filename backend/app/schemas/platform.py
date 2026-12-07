from datetime import date, datetime

from pydantic import Field

from app.core.enums import ClubStatus
from app.schemas.common import Money, Schema, partial_model


class PlanCreate(Schema):
    name: str = Field(min_length=2, max_length=80)
    price_month: Money = Field(ge=0)
    max_athletes: int | None = None
    max_branches: int | None = None
    features: list[str] = Field(default_factory=list)
    is_active: bool = True


class PlanRead(PlanCreate):
    id: int


PlanUpdate = partial_model(PlanCreate)


class PlatformClubRead(Schema):
    id: int
    name: str
    slug: str
    email: str | None = None
    phone: str | None = None
    status: ClubStatus
    plan_id: int | None = None
    plan_name: str | None = None
    plan_expires_at: date | None = None
    athletes_count: int = 0
    users_count: int = 0
    created_at: datetime


class PlatformClubUpdate(Schema):
    status: ClubStatus | None = None
    plan_id: int | None = None
    plan_expires_at: date | None = None


class PlatformAnalytics(Schema):
    clubs_total: int
    clubs_active: int
    clubs_trial: int
    clubs_suspended: int
    athletes_total: int
    mrr: float
    arr: float
    churn_rate: float
    growth: list[dict]
    by_plan: list[dict]
