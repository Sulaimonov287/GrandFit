from datetime import date, datetime

from pydantic import EmailStr, Field

from app.core.enums import AthleteEventKind, AthleteStatus, Gender, SalaryScheme
from app.schemas.club import BranchRead, DirectionRead
from app.schemas.common import Money, Schema, partial_model


class AccountIn(Schema):
    """Optional login account created together with a coach / athlete profile."""

    email: EmailStr
    password: str = Field(min_length=6, max_length=128)


# ---------- Coach ----------
class CoachBase(Schema):
    full_name: str = Field(min_length=2, max_length=160)
    phone: str | None = None
    email: str | None = None
    photo_url: str | None = None
    specialization: str | None = None
    experience_years: int = Field(default=0, ge=0)
    bio: str | None = None
    certificates: list[str] = Field(default_factory=list)
    salary_scheme: SalaryScheme = SalaryScheme.per_session
    salary_rate: Money = Field(default=0, ge=0)
    is_active: bool = True


class CoachCreate(CoachBase):
    direction_ids: list[int] = Field(default_factory=list)
    branch_ids: list[int] = Field(default_factory=list)
    account: AccountIn | None = None


CoachUpdate = partial_model(CoachCreate)


class CoachRead(CoachBase):
    id: int
    user_id: int | None = None
    directions: list[DirectionRead] = []
    branches: list[BranchRead] = []
    created_at: datetime


# ---------- Athlete ----------
class AthleteBase(Schema):
    full_name: str = Field(min_length=2, max_length=160)
    birth_date: date | None = None
    gender: Gender | None = None
    phone: str | None = None
    email: str | None = None
    photo_url: str | None = None
    goal: str | None = None
    medical_notes: str | None = None
    medical_cert_until: date | None = None
    branch_id: int | None = None
    documents: list[dict] = Field(default_factory=list)


class AthleteCreate(AthleteBase):
    account: AccountIn | None = None
    group_ids: list[int] = Field(default_factory=list)


AthleteUpdate = partial_model(AthleteBase)


class ParentBrief(Schema):
    id: int
    full_name: str
    email: str
    phone: str | None = None


class AthleteRead(AthleteBase):
    id: int
    status: AthleteStatus
    user_id: int | None = None
    qr_token: str
    parents: list[ParentBrief] = []
    created_at: datetime


class AthleteListItem(Schema):
    id: int
    full_name: str
    birth_date: date | None = None
    gender: Gender | None = None
    phone: str | None = None
    photo_url: str | None = None
    status: AthleteStatus
    branch_id: int | None = None
    medical_cert_until: date | None = None
    created_at: datetime
    # computed
    active_subscription: str | None = None
    visits_left: int | None = None
    subscription_end: date | None = None
    debt: float = 0
    groups: list[str] = []


class ParentCreate(Schema):
    full_name: str = Field(min_length=2)
    email: EmailStr
    password: str | None = Field(default=None, min_length=6)
    phone: str | None = None


class AthleteEventCreate(Schema):
    kind: AthleteEventKind
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None
    event_date: date = Field(default_factory=date.today)


class AthleteEventRead(AthleteEventCreate):
    id: int
    athlete_id: int
    created_at: datetime
