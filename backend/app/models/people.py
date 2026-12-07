from datetime import date
from decimal import Decimal

from sqlalchemy import Column, Date, ForeignKey, Numeric, String, Table, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, JSONType
from app.core.enums import AthleteEventKind, AthleteStatus, Gender, SalaryScheme
from app.core.security import generate_qr_token
from app.models.base import IdMixin, TenantMixin, TimestampMixin, enum_col
from app.models.club import Branch, SportDirection
from app.models.user import User

coach_directions = Table(
    "coach_directions",
    Base.metadata,
    Column("coach_id", ForeignKey("coaches.id", ondelete="CASCADE"), primary_key=True),
    Column("direction_id", ForeignKey("sport_directions.id", ondelete="CASCADE"), primary_key=True),
)

coach_branches = Table(
    "coach_branches",
    Base.metadata,
    Column("coach_id", ForeignKey("coaches.id", ondelete="CASCADE"), primary_key=True),
    Column("branch_id", ForeignKey("branches.id", ondelete="CASCADE"), primary_key=True),
)

parent_links = Table(
    "parent_links",
    Base.metadata,
    Column("parent_user_id", ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("athlete_id", ForeignKey("athletes.id", ondelete="CASCADE"), primary_key=True),
)


class Coach(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "coaches"

    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), unique=True)
    full_name: Mapped[str] = mapped_column(String(160))
    phone: Mapped[str | None] = mapped_column(String(40))
    email: Mapped[str | None] = mapped_column(String(160))
    photo_url: Mapped[str | None] = mapped_column(String(500))
    specialization: Mapped[str | None] = mapped_column(String(200))
    experience_years: Mapped[int] = mapped_column(default=0)
    bio: Mapped[str | None] = mapped_column(Text)
    certificates: Mapped[list] = mapped_column(JSONType, default=list)
    salary_scheme: Mapped[SalaryScheme] = mapped_column(enum_col(SalaryScheme), default=SalaryScheme.per_session)
    salary_rate: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0)
    is_active: Mapped[bool] = mapped_column(default=True)

    user: Mapped[User | None] = relationship()
    directions: Mapped[list[SportDirection]] = relationship(secondary=coach_directions, lazy="selectin")
    branches: Mapped[list[Branch]] = relationship(secondary=coach_branches, lazy="selectin")


class Athlete(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "athletes"

    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), unique=True)
    branch_id: Mapped[int | None] = mapped_column(ForeignKey("branches.id", ondelete="SET NULL"))
    full_name: Mapped[str] = mapped_column(String(160), index=True)
    birth_date: Mapped[date | None] = mapped_column(Date)
    gender: Mapped[Gender | None] = mapped_column(enum_col(Gender))
    phone: Mapped[str | None] = mapped_column(String(40))
    email: Mapped[str | None] = mapped_column(String(160))
    photo_url: Mapped[str | None] = mapped_column(String(500))
    goal: Mapped[str | None] = mapped_column(String(300))
    medical_notes: Mapped[str | None] = mapped_column(Text)
    medical_cert_until: Mapped[date | None] = mapped_column(Date)
    documents: Mapped[list] = mapped_column(JSONType, default=list)
    qr_token: Mapped[str] = mapped_column(String(64), unique=True, index=True, default=generate_qr_token)
    status: Mapped[AthleteStatus] = mapped_column(enum_col(AthleteStatus), default=AthleteStatus.active, index=True)

    user: Mapped[User | None] = relationship(foreign_keys=[user_id])
    parents: Mapped[list[User]] = relationship(secondary=parent_links, lazy="selectin")


class AthleteEvent(IdMixin, TenantMixin, TimestampMixin, Base):
    """История спортсмена: травмы, достижения, заметки."""

    __tablename__ = "athlete_events"

    athlete_id: Mapped[int] = mapped_column(ForeignKey("athletes.id", ondelete="CASCADE"), index=True)
    kind: Mapped[AthleteEventKind] = mapped_column(enum_col(AthleteEventKind))
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    event_date: Mapped[date] = mapped_column(Date, default=date.today)

