from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.core.enums import LeadStatus, PaymentKind, PaymentMethod, SubscriptionStatus, TariffKind
from app.models.base import IdMixin, TenantMixin, TimestampMixin, enum_col, now_local
from app.models.people import Athlete


class Tariff(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "tariffs"

    direction_id: Mapped[int | None] = mapped_column(ForeignKey("sport_directions.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(160))
    kind: Mapped[TariffKind] = mapped_column(enum_col(TariffKind))
    duration_days: Mapped[int] = mapped_column(default=30)
    visits_count: Mapped[int | None] = mapped_column()  # NULL = безлимит
    price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    freeze_days_allowed: Mapped[int] = mapped_column(default=0)
    max_members: Mapped[int] = mapped_column(default=1)  # для семейных
    description: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class PromoCode(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "promo_codes"
    __table_args__ = (UniqueConstraint("club_id", "code"),)

    code: Mapped[str] = mapped_column(String(40))
    discount_percent: Mapped[int] = mapped_column(default=10)
    valid_until: Mapped[date | None] = mapped_column(Date)
    max_uses: Mapped[int | None] = mapped_column()
    used_count: Mapped[int] = mapped_column(default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Subscription(IdMixin, TenantMixin, TimestampMixin, Base):
    """Абонемент спортсмена."""

    __tablename__ = "subscriptions"

    athlete_id: Mapped[int] = mapped_column(ForeignKey("athletes.id", ondelete="CASCADE"), index=True)
    tariff_id: Mapped[int] = mapped_column(ForeignKey("tariffs.id", ondelete="RESTRICT"))
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date, index=True)
    visits_total: Mapped[int | None] = mapped_column()
    visits_left: Mapped[int | None] = mapped_column()
    status: Mapped[SubscriptionStatus] = mapped_column(
        enum_col(SubscriptionStatus), default=SubscriptionStatus.active, index=True
    )
    frozen_from: Mapped[date | None] = mapped_column(Date)
    frozen_until: Mapped[date | None] = mapped_column(Date)
    freeze_days_used: Mapped[int] = mapped_column(default=0)
    auto_renew: Mapped[bool] = mapped_column(Boolean, default=False)
    price: Mapped[Decimal] = mapped_column(Numeric(12, 2))  # итоговая цена со скидкой
    discount_percent: Mapped[int] = mapped_column(default=0)
    paid_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0)
    promo_code: Mapped[str | None] = mapped_column(String(40))
    expiry_notified: Mapped[bool] = mapped_column(Boolean, default=False)

    tariff: Mapped[Tariff] = relationship(lazy="joined")
    athlete: Mapped[Athlete] = relationship(lazy="joined")

    @property
    def debt(self) -> Decimal:
        return max(Decimal(0), Decimal(self.price) - Decimal(self.paid_amount))


class Payment(IdMixin, TenantMixin, Base):
    __tablename__ = "payments"

    athlete_id: Mapped[int | None] = mapped_column(ForeignKey("athletes.id", ondelete="SET NULL"), index=True)
    subscription_id: Mapped[int | None] = mapped_column(ForeignKey("subscriptions.id", ondelete="SET NULL"))
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    method: Mapped[PaymentMethod] = mapped_column(enum_col(PaymentMethod), default=PaymentMethod.cash)
    kind: Mapped[PaymentKind] = mapped_column(enum_col(PaymentKind), default=PaymentKind.income)
    note: Mapped[str | None] = mapped_column(String(300))
    paid_at: Mapped[datetime] = mapped_column(DateTime, default=now_local, index=True)
    created_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    athlete: Mapped[Athlete | None] = relationship(lazy="joined")


class Expense(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "expenses"

    branch_id: Mapped[int | None] = mapped_column(ForeignKey("branches.id", ondelete="SET NULL"))
    category: Mapped[str] = mapped_column(String(80))  # аренда, зарплата, инвентарь...
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    expense_date: Mapped[date] = mapped_column(Date, default=date.today, index=True)
    note: Mapped[str | None] = mapped_column(String(300))


class Lead(IdMixin, TenantMixin, TimestampMixin, Base):
    """CRM: потенциальный клиент."""

    __tablename__ = "leads"

    full_name: Mapped[str] = mapped_column(String(160))
    phone: Mapped[str | None] = mapped_column(String(40))
    email: Mapped[str | None] = mapped_column(String(160))
    source: Mapped[str | None] = mapped_column(String(80))  # instagram, сайт, рекомендация
    direction_id: Mapped[int | None] = mapped_column(ForeignKey("sport_directions.id", ondelete="SET NULL"))
    status: Mapped[LeadStatus] = mapped_column(enum_col(LeadStatus), default=LeadStatus.new, index=True)
    trial_at: Mapped[datetime | None] = mapped_column(DateTime)
    note: Mapped[str | None] = mapped_column(Text)
    athlete_id: Mapped[int | None] = mapped_column(ForeignKey("athletes.id", ondelete="SET NULL"))
