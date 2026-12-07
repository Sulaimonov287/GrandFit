"""
GrandFit Marketplace (sports goods) and online payments.

* Product           — an item a club sells: boxing gloves, footballs, swim goggles, uniform...
* Order / OrderItem — a buyer's order at ONE club (price and name are snapshotted at order time).
* OnlineTransaction — one online payment attempt through a provider (Alif, Dushanbe City, Хумо, cards).
* PaymentEvent      — append-only journal of everything that happened to transactions
                      (checkout created, webhook received, signature rejected, reconciliation...).
"""

from datetime import datetime
from decimal import Decimal

from sqlalchemy import Boolean, DateTime, ForeignKey, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, JSONType
from app.core.enums import DeliveryMethod, OrderPayment, OrderStatus, ProductCategory, ProductStatus, TxnPurpose, TxnStatus
from app.models.base import IdMixin, TenantMixin, TimestampMixin, enum_col, now_local


class Product(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "products"

    name: Mapped[str] = mapped_column(String(160), index=True)
    category: Mapped[ProductCategory] = mapped_column(enum_col(ProductCategory), index=True)
    brand: Mapped[str | None] = mapped_column(String(80))
    description: Mapped[str | None] = mapped_column(Text)
    price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    old_price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))  # crossed-out price for discounts
    stock: Mapped[int] = mapped_column(default=0)  # units available (reserved by unpaid orders are subtracted)
    sizes: Mapped[list] = mapped_column(JSONType, default=list)  # ["10 oz", "12 oz"] / ["S", "M", "L"] / ["4", "5"]
    images: Mapped[list] = mapped_column(JSONType, default=list)  # image URLs, first one is the cover
    sku: Mapped[str | None] = mapped_column(String(60))
    sold: Mapped[int] = mapped_column(default=0)  # for "popular" sorting
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    # moderation: members propose products, the club owner / manager approves them.
    # Products created by the club administration are approved immediately.
    status: Mapped[ProductStatus] = mapped_column(enum_col(ProductStatus), default=ProductStatus.approved, index=True)
    submitted_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    reviewed_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime)
    reject_reason: Mapped[str | None] = mapped_column(String(300))

    submitted_by = relationship("User", foreign_keys=[submitted_by_id], lazy="joined")

    @property
    def submitted_by_name(self) -> str | None:
        return self.submitted_by.full_name if self.submitted_by else None


class Order(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "orders"

    token: Mapped[str] = mapped_column(String(48), unique=True, index=True)  # public link for the buyer
    idempotency_key: Mapped[str | None] = mapped_column(String(80), unique=True)  # double click -> same order
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    buyer_name: Mapped[str] = mapped_column(String(160))
    phone: Mapped[str] = mapped_column(String(40))
    email: Mapped[str | None] = mapped_column(String(160))
    delivery: Mapped[DeliveryMethod] = mapped_column(enum_col(DeliveryMethod), default=DeliveryMethod.pickup)
    address: Mapped[str | None] = mapped_column(String(300))
    comment: Mapped[str | None] = mapped_column(String(500))
    payment: Mapped[OrderPayment] = mapped_column(enum_col(OrderPayment), default=OrderPayment.card)
    status: Mapped[OrderStatus] = mapped_column(enum_col(OrderStatus), default=OrderStatus.new, index=True)
    is_paid: Mapped[bool] = mapped_column(Boolean, default=False)
    total: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    currency: Mapped[str] = mapped_column(String(8), default="TJS")
    payment_id: Mapped[int | None] = mapped_column(ForeignKey("payments.id", ondelete="SET NULL"))
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=now_local, onupdate=now_local)

    items: Mapped[list["OrderItem"]] = relationship(cascade="all, delete-orphan", lazy="selectin", order_by=lambda: OrderItem.id)

    @property
    def number(self) -> str:
        return f"M-{self.id:05d}"


class OrderItem(IdMixin, Base):
    __tablename__ = "order_items"

    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(160))
    size: Mapped[str | None] = mapped_column(String(40))
    price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    qty: Mapped[int] = mapped_column(default=1)
    image: Mapped[str | None] = mapped_column(String(500))


class OnlineTransaction(IdMixin, TimestampMixin, Base):
    __tablename__ = "online_transactions"
    __table_args__ = (UniqueConstraint("user_id", "idempotency_key"),)

    club_id: Mapped[int] = mapped_column(ForeignKey("clubs.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    athlete_id: Mapped[int | None] = mapped_column(ForeignKey("athletes.id", ondelete="SET NULL"), index=True)
    purpose: Mapped[TxnPurpose] = mapped_column(enum_col(TxnPurpose))
    tariff_id: Mapped[int | None] = mapped_column(ForeignKey("tariffs.id", ondelete="SET NULL"))
    subscription_id: Mapped[int | None] = mapped_column(ForeignKey("subscriptions.id", ondelete="SET NULL"))
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id", ondelete="SET NULL"), index=True)
    payment_id: Mapped[int | None] = mapped_column(ForeignKey("payments.id", ondelete="SET NULL"))
    promo_code: Mapped[str | None] = mapped_column(String(40))
    discount_percent: Mapped[int] = mapped_column(default=0)
    description: Mapped[str] = mapped_column(String(300))

    provider: Mapped[str] = mapped_column(String(32), index=True)
    pay_method: Mapped[str] = mapped_column(String(16), default="card")  # card | phone (wallet: Alif Mobi, DC Next, Humo Pay)
    payer_phone: Mapped[str | None] = mapped_column(String(20))
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    currency: Mapped[str] = mapped_column(String(8))
    status: Mapped[TxnStatus] = mapped_column(enum_col(TxnStatus), default=TxnStatus.pending, index=True)
    idempotency_key: Mapped[str] = mapped_column(String(80))
    checkout_token: Mapped[str] = mapped_column(String(64), unique=True, index=True)  # public id for the payment page
    provider_txn_id: Mapped[str | None] = mapped_column(String(120), index=True)
    card_mask: Mapped[str | None] = mapped_column(String(32))  # "9762 •••• 1234" — never the full number
    card_brand: Mapped[str | None] = mapped_column(String(32))
    error: Mapped[str | None] = mapped_column(String(300))
    paid_at: Mapped[datetime | None] = mapped_column(DateTime)
    expires_at: Mapped[datetime] = mapped_column(DateTime)

    athlete = relationship("Athlete", lazy="joined")
    tariff = relationship("Tariff", lazy="joined")


class PaymentEvent(IdMixin, TimestampMixin, Base):
    __tablename__ = "payment_events"

    club_id: Mapped[int | None] = mapped_column(ForeignKey("clubs.id", ondelete="CASCADE"), index=True)
    transaction_id: Mapped[int | None] = mapped_column(ForeignKey("online_transactions.id", ondelete="CASCADE"), index=True)
    provider: Mapped[str] = mapped_column(String(32))
    # checkout_created | webhook | signature_invalid | duplicate | amount_mismatch | paid | failed | reconciled | ...
    kind: Mapped[str] = mapped_column(String(40), index=True)
    event_id: Mapped[str | None] = mapped_column(String(120), index=True)  # provider's event id (dedup)
    message: Mapped[str | None] = mapped_column(String(500))
    payload: Mapped[dict] = mapped_column(JSONType, default=dict)
