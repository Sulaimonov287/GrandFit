from datetime import date, datetime

from pydantic import Field

from app.core.enums import ClubStatus, SportType
from app.schemas.common import Schema, partial_model


class ClubRead(Schema):
    id: int
    name: str
    slug: str
    logo_url: str | None = None
    description: str | None = None
    phone: str | None = None
    email: str | None = None
    website: str | None = None
    currency: str
    status: ClubStatus
    plan_id: int | None = None
    plan_expires_at: date | None = None
    created_at: datetime


class ClubUpdate(Schema):
    name: str | None = None
    logo_url: str | None = None
    description: str | None = None
    phone: str | None = None
    email: str | None = None
    website: str | None = None
    currency: str | None = None


class BranchCreate(Schema):
    name: str = Field(min_length=1, max_length=160)
    address: str | None = None
    phone: str | None = None
    opening_hours: dict = Field(default_factory=dict)
    is_active: bool = True


class BranchRead(BranchCreate):
    id: int


BranchUpdate = partial_model(BranchCreate)


class DirectionCreate(Schema):
    name: str = Field(min_length=1, max_length=120)
    sport_type: SportType = SportType.other
    color: str = "#6366f1"
    description: str | None = None
    is_active: bool = True


class DirectionRead(DirectionCreate):
    id: int


DirectionUpdate = partial_model(DirectionCreate)


class HallCreate(Schema):
    branch_id: int
    name: str = Field(min_length=1, max_length=120)
    capacity: int = Field(default=20, ge=1)
    equipment: list[str] = Field(default_factory=list)
    is_active: bool = True


class HallRead(HallCreate):
    id: int


HallUpdate = partial_model(HallCreate)
