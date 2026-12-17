from datetime import date, datetime
from typing import Literal

from pydantic import EmailStr, Field, model_validator

from app.core.enums import ApplicationStatus, Gender
from app.schemas.common import Schema


# ---------------------------------------------------------------- coach applications
class CoachApplicationIn(Schema):
    club_slug: str
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    phone: str | None = Field(default=None, max_length=40)
    direction_id: int | None = None
    specialization: str | None = Field(default=None, max_length=200)
    experience_years: int = Field(default=0, ge=0, le=70)
    message: str | None = Field(default=None, max_length=1000)
    email_code: str | None = Field(None, max_length=12, description="Код из письма (POST /auth/register/send-code)")


class ApplicantBrief(Schema):
    id: int
    full_name: str
    email: str
    phone: str | None = None


class CoachApplicationRead(Schema):
    id: int
    status: ApplicationStatus
    direction_id: int | None = None
    specialization: str | None = None
    experience_years: int
    message: str | None = None
    reject_reason: str | None = None
    group_id: int | None = None
    created_at: datetime
    reviewed_at: datetime | None = None
    user: ApplicantBrief


class ApproveIn(Schema):
    group_name: str | None = Field(default=None, max_length=120)
    direction_id: int | None = None
    capacity: int = Field(default=20, ge=1, le=200)


class RejectIn(Schema):
    reason: str | None = Field(default=None, max_length=300)


# ---------------------------------------------------------------- coach registers people
class TeamMemberIn(Schema):
    """A coach registers a person and chooses the role himself."""

    role: Literal["athlete", "parent"]
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    phone: str | None = Field(default=None, max_length=40)
    # athlete
    group_id: int | None = None
    birth_date: date | None = None
    gender: Gender | None = None
    # parent
    child_ids: list[int] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def _check(self):
        if self.role == "athlete" and not self.group_id:
            raise ValueError("Для спортсмена выберите группу")
        if self.role == "parent" and not self.child_ids:
            raise ValueError("Для родителя выберите хотя бы одного ребёнка")
        return self


class TeamPerson(Schema):
    user_id: int | None = None
    athlete_id: int | None = None
    role: Literal["athlete", "parent"]
    full_name: str
    email: str | None = None
    phone: str | None = None
    groups: list[str] = []
    children: list[str] = []
    has_account: bool
