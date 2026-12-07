from datetime import date, datetime

from pydantic import Field

from app.core.enums import LeadStatus, PaymentKind, PaymentMethod, SubscriptionStatus, TariffKind
from app.schemas.common import Money, Schema, partial_model
from app.schemas.training import AthleteMini


# ---------- Tariffs ----------
class TariffCreate(Schema):
    name: str = Field(min_length=1, max_length=160)
    kind: TariffKind
    direction_id: int | None = None
    duration_days: int = Field(default=30, ge=1, le=3660)
    visits_count: int | None = Field(default=None, ge=1)
    price: Money = Field(ge=0)
    freeze_days_allowed: int = Field(default=0, ge=0)
    max_members: int = Field(default=1, ge=1)
    description: str | None = None
    is_active: bool = True


class TariffRead(TariffCreate):
    id: int


TariffUpdate = partial_model(TariffCreate)


# ---------- Promo ----------
class PromoCreate(Schema):
    code: str = Field(min_length=2, max_length=40)
    discount_percent: int = Field(ge=1, le=100)
    valid_until: date | None = None
    max_uses: int | None = Field(default=None, ge=1)
    is_active: bool = True


class PromoRead(PromoCreate):
    id: int
    used_count: int


PromoUpdate = partial_model(PromoCreate)


# ---------- Subscriptions ----------
class SubscriptionCreate(Schema):
    athlete_id: int
    tariff_id: int
    start_date: date | None = None
    promo_code: str | None = None
    discount_percent: int | None = Field(default=None, ge=0, le=100)
    auto_renew: bool = False
    # Принять оплату сразу
    pay_amount: Money | None = Field(default=None, ge=0)
    pay_method: PaymentMethod = PaymentMethod.cash


class TariffMini(Schema):
    id: int
    name: str
    kind: TariffKind
    visits_count: int | None = None
    freeze_days_allowed: int


class SubscriptionRead(Schema):
    id: int
    athlete_id: int
    tariff_id: int
    start_date: date
    end_date: date
    visits_total: int | None = None
    visits_left: int | None = None
    status: SubscriptionStatus
    frozen_from: date | None = None
    frozen_until: date | None = None
    freeze_days_used: int
    auto_renew: bool
    price: Money
    discount_percent: int
    paid_amount: Money
    debt: Money
    promo_code: str | None = None
    tariff: TariffMini
    athlete: AthleteMini
    created_at: datetime


class FreezeIn(Schema):
    days: int = Field(ge=1, le=365)


class ExtendIn(Schema):
    days: int = Field(default=0, ge=0, le=3660)
    visits: int = Field(default=0, ge=0, le=1000)


class CancelIn(Schema):
    refund_amount: Money = Field(default=0, ge=0)
    refund_method: PaymentMethod = PaymentMethod.cash
    reason: str | None = None


# ---------- Payments ----------
class PaymentCreate(Schema):
    athlete_id: int | None = None
    subscription_id: int | None = None
    amount: Money = Field(gt=0)
    method: PaymentMethod = PaymentMethod.cash
    kind: PaymentKind = PaymentKind.income
    note: str | None = None
    paid_at: datetime | None = None


class PaymentRead(Schema):
    id: int
    athlete_id: int | None = None
    subscription_id: int | None = None
    amount: Money
    method: PaymentMethod
    kind: PaymentKind
    note: str | None = None
    paid_at: datetime
    athlete: AthleteMini | None = None


# ---------- Expenses ----------
class ExpenseCreate(Schema):
    category: str = Field(min_length=1, max_length=80)
    amount: Money = Field(gt=0)
    expense_date: date = Field(default_factory=date.today)
    branch_id: int | None = None
    note: str | None = None


class ExpenseRead(ExpenseCreate):
    id: int


ExpenseUpdate = partial_model(ExpenseCreate)


# ---------- CRM Leads ----------
class LeadCreate(Schema):
    full_name: str = Field(min_length=2, max_length=160)
    phone: str | None = None
    email: str | None = None
    source: str | None = None
    direction_id: int | None = None
    status: LeadStatus = LeadStatus.new
    trial_at: datetime | None = None
    note: str | None = None


class LeadRead(LeadCreate):
    id: int
    athlete_id: int | None = None
    created_at: datetime


LeadUpdate = partial_model(LeadCreate)


class PublicTrialIn(Schema):
    full_name: str = Field(min_length=2, max_length=160)
    phone: str = Field(min_length=5, max_length=40)
    direction_id: int | None = None
    note: str | None = Field(default=None, max_length=500)
