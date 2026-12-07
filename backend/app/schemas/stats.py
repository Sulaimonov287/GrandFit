import re
from datetime import date, datetime
from typing import Any

from pydantic import Field, field_validator

from app.core.enums import MetricType, SportType
from app.schemas.common import Schema
from app.schemas.training import AthleteMini

_KEY_RE = re.compile(r"^[a-z][a-z0-9_]{0,39}$")


class MetricDef(Schema):
    key: str
    label: str = Field(min_length=1, max_length=80)
    type: MetricType = MetricType.number
    unit: str | None = None
    higher_is_better: bool = True

    @field_validator("key")
    @classmethod
    def _key(cls, v: str) -> str:
        if not _KEY_RE.match(v):
            raise ValueError("key must be snake_case latin, e.g. 'wins' or 'distance_m'")
        return v


class TemplateCreate(Schema):
    name: str = Field(min_length=1, max_length=120)
    sport_type: SportType = SportType.other
    direction_id: int | None = None
    description: str | None = None
    metrics: list[MetricDef] = Field(min_length=1)

    @field_validator("metrics")
    @classmethod
    def _unique(cls, v: list[MetricDef]) -> list[MetricDef]:
        keys = [m.key for m in v]
        if len(keys) != len(set(keys)):
            raise ValueError("metric keys must be unique")
        return v


class TemplateRead(TemplateCreate):
    id: int
    club_id: int | None = None
    is_global: bool = False


class TemplateUpdate(Schema):
    name: str | None = None
    description: str | None = None
    direction_id: int | None = None
    metrics: list[MetricDef] | None = None


class StatRecordCreate(Schema):
    athlete_id: int
    template_id: int
    recorded_on: date = Field(default_factory=date.today)
    session_id: int | None = None
    values: dict[str, Any]
    note: str | None = None


class StatRecordRead(Schema):
    id: int
    athlete_id: int
    template_id: int
    recorded_on: date
    session_id: int | None = None
    values: dict[str, Any]
    note: str | None = None
    created_at: datetime


class LeaderboardRow(Schema):
    athlete: AthleteMini
    value: float
    records: int
