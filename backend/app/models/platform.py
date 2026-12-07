from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Numeric, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, JSONType
from app.core.enums import ClubStatus
from app.models.base import IdMixin, TimestampMixin, enum_col, now_local


class SaasPlan(IdMixin, TimestampMixin, Base):
    """Subscription plan of the SaaS platform itself (what clubs pay us)."""

    __tablename__ = "saas_plans"

    name: Mapped[str] = mapped_column(String(80), unique=True)
    price_month: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0)
    max_athletes: Mapped[int | None] = mapped_column(default=None)
    max_branches: Mapped[int | None] = mapped_column(default=None)
    features: Mapped[list] = mapped_column(JSONType, default=list)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Club(IdMixin, TimestampMixin, Base):
    """Tenant."""

    __tablename__ = "clubs"

    name: Mapped[str] = mapped_column(String(160))
    slug: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    logo_url: Mapped[str | None] = mapped_column(String(500))
    description: Mapped[str | None] = mapped_column(Text)
    phone: Mapped[str | None] = mapped_column(String(40))
    email: Mapped[str | None] = mapped_column(String(160))
    website: Mapped[str | None] = mapped_column(String(200))
    currency: Mapped[str] = mapped_column(String(8), default="TJS")
    status: Mapped[ClubStatus] = mapped_column(enum_col(ClubStatus), default=ClubStatus.trial)
    status_changed_at: Mapped[datetime] = mapped_column(DateTime, default=now_local)
    plan_id: Mapped[int | None] = mapped_column(ForeignKey("saas_plans.id", ondelete="SET NULL"))
    plan_expires_at: Mapped[date | None] = mapped_column(Date)

    plan: Mapped[SaasPlan | None] = relationship(lazy="joined")
