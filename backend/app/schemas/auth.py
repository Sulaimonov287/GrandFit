from datetime import date, datetime

from pydantic import EmailStr, Field

from app.core.enums import ClubStatus, Gender, Role
from app.schemas.common import Schema


class ClubBrief(Schema):
    id: int
    name: str
    slug: str
    logo_url: str | None = None
    currency: str
    status: ClubStatus


class UserRead(Schema):
    id: int
    email: EmailStr
    full_name: str
    phone: str | None = None
    role: Role
    is_active: bool
    email_verified: bool = False
    club_id: int | None = None
    club: ClubBrief | None = None
    created_at: datetime


class TokenResponse(Schema):
    access_token: str
    token_type: str = "bearer"
    user: UserRead


class RegisterHomeIn(Schema):
    """Sign-up for people who train on their own (at home), without a club."""

    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    email_code: str | None = Field(None, max_length=12, description="Код из письма (POST /auth/register/send-code); обязателен, если отправка писем подключена")
    password: str = Field(min_length=6, max_length=128)
    phone: str | None = Field(default=None, max_length=40)
    gender: Gender | None = None
    birth_date: date | None = None
    goal: str | None = Field(default=None, max_length=300)


class RegisterClubIn(Schema):
    club_name: str = Field(min_length=2, max_length=160)
    full_name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    email_code: str | None = Field(None, max_length=12, description="Код из письма (POST /auth/register/send-code); обязателен, если отправка писем подключена")
    password: str = Field(min_length=6, max_length=128)
    phone: str | None = None
    city: str | None = Field(default=None, max_length=120)
    sports: str | None = Field(default=None, max_length=300)
    message: str | None = Field(default=None, max_length=2000)


class ClubApplicationSent(Schema):
    status: str = "pending"
    club: str
    email: str


class StaffCreate(Schema):
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    full_name: str = Field(min_length=2)
    phone: str | None = None
    role: Role = Role.manager


class StaffUpdate(Schema):
    full_name: str | None = None
    phone: str | None = None
    role: Role | None = None
    is_active: bool | None = None


class ProfileUpdate(Schema):
    full_name: str | None = None
    phone: str | None = None
    telegram_chat_id: str | None = None


class PasswordChange(Schema):
    current_password: str
    new_password: str = Field(min_length=6, max_length=128)
