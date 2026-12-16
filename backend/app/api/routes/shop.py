"""
GrandFit Marketplace — sports goods.

Clubs sell products (boxing gloves, footballs, goggles, uniform...); the public marketplace shows
the goods of all clubs. A buyer (guest or signed-in) orders from ONE club at a time, pays online
(Alif / Dushanbe City / Хумо / Visa) or on pickup. Stock is reserved when the order is placed and
returned if the order is cancelled. Paid orders land in the club's finance as online payments.
"""

import secrets
from collections import defaultdict
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

import jwt
from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from fastapi.security import OAuth2PasswordBearer
from pydantic import Field, field_validator
from sqlalchemy import func, or_, select

from app.api.deps import DB, AdminCtx, MemberCtx, get_owned
from app.core.config import settings
from app.core.enums import (
    ADMIN_ROLES,
    ClubStatus,
    DeliveryMethod,
    OrderPayment,
    OrderStatus,
    PaymentKind,
    PaymentMethod,
    ProductCategory,
    ProductStatus,
    Role,
)
from app.core.security import decode_token
from app.models import Branch, Club, OnlineTransaction, Order, OrderItem, Product, User
from app.models.base import now_local
from app.schemas.common import Money, Schema
from app.services.notifications import notify
from app.services.payments import service as pay
from app.services.payments.providers import enabled_providers
from app.services.subscriptions import register_payment

router = APIRouter(tags=["Marketplace"])

LIVE = (ClubStatus.active, ClubStatus.trial)
CATEGORIES = {
    ProductCategory.combat: "Единоборства",
    ProductCategory.football: "Футбол",
    ProductCategory.swimming: "Плавание",
    ProductCategory.fitness: "Фитнес и тренажёры",
    ProductCategory.clothing: "Одежда и форма",
    ProductCategory.shoes: "Обувь",
    ProductCategory.nutrition: "Спортивное питание",
    ProductCategory.accessories: "Аксессуары",
}

_optional_bearer = OAuth2PasswordBearer(tokenUrl=f"{settings.API_PREFIX}/auth/login", auto_error=False)


def optional_user(db: DB, token: Annotated[str | None, Depends(_optional_bearer)] = None) -> User | None:
    """Marketplace works for guests; a signed-in buyer gets the order in «Мои покупки»."""
    if not token:
        return None
    try:
        user = db.get(User, int(decode_token(token)["sub"]))
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
    return user if user and user.is_active else None


# ---------------------------------------------------------------- schemas
class ProductIn(Schema):
    name: str = Field(min_length=2, max_length=160)
    category: ProductCategory
    brand: str | None = Field(default=None, max_length=80)
    description: str | None = Field(default=None, max_length=4000)
    price: Money = Field(gt=0)
    old_price: Money | None = Field(default=None, gt=0)
    stock: int = Field(default=0, ge=0, le=100000)
    sizes: list[str] = Field(default_factory=list, max_length=30)
    images: list[str] = Field(default_factory=list, max_length=8)
    sku: str | None = Field(default=None, max_length=60)
    is_active: bool = True

    @field_validator("sizes", "images")
    @classmethod
    def _clean(cls, v: list[str]) -> list[str]:
        return [s.strip() for s in v if s and s.strip()]


class ProductUpdate(Schema):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    category: ProductCategory | None = None
    brand: str | None = None
    description: str | None = None
    price: Money | None = Field(default=None, gt=0)
    old_price: Money | None = None
    stock: int | None = Field(default=None, ge=0, le=100000)
    sizes: list[str] | None = None
    images: list[str] | None = None
    sku: str | None = None
    is_active: bool | None = None


class ProductRead(ProductIn):
    id: int
    sold: int
    created_at: datetime
    status: ProductStatus = ProductStatus.approved
    reject_reason: str | None = None
    submitted_by_id: int | None = None
    submitted_by_name: str | None = None
    reviewed_at: datetime | None = None


class MemberProductIn(ProductIn):
    """What a club member proposes: same fields, but it always goes to moderation."""


class RejectIn(Schema):
    reason: str = Field(min_length=3, max_length=300)


class Seller(Schema):
    slug: str
    name: str
    phone: str | None = None
    address: str | None = None


class PublicProduct(ProductRead):
    seller: Seller
    category_label: str = ""
    discount_percent: int | None = None
    seller_person: str | None = None  # «Алишер К.» when a club member published the item

    # moderation details are internal to the club
    reject_reason: str | None = Field(default=None, exclude=True)
    submitted_by_id: int | None = Field(default=None, exclude=True)
    submitted_by_name: str | None = Field(default=None, exclude=True)
    reviewed_at: datetime | None = Field(default=None, exclude=True)


class OrderItemIn(Schema):
    product_id: int
    size: str | None = Field(default=None, max_length=40)
    qty: int = Field(default=1, ge=1, le=20)


class OrderIn(Schema):
    items: list[OrderItemIn] = Field(min_length=1, max_length=30)
    buyer_name: str = Field(min_length=2, max_length=160)
    phone: str = Field(min_length=5, max_length=40)
    email: str | None = Field(default=None, max_length=160)
    delivery: DeliveryMethod = DeliveryMethod.pickup
    address: str | None = Field(default=None, max_length=300)
    comment: str | None = Field(default=None, max_length=500)
    payment: OrderPayment = OrderPayment.card
    provider: str | None = None
    pay_method: Literal["card", "phone"] = "card"  # card number or wallet by phone (Alif Mobi, DC Next, Humo Pay)
    wallet_phone: str | None = Field(default=None, max_length=20)  # defaults to the buyer's phone


class OrderItemRead(Schema):
    id: int
    product_id: int | None = None
    name: str
    size: str | None = None
    price: Money
    qty: int
    image: str | None = None


class OrderRead(Schema):
    id: int
    number: str
    token: str
    status: OrderStatus
    is_paid: bool
    payment: OrderPayment
    delivery: DeliveryMethod
    address: str | None = None
    buyer_name: str
    phone: str
    email: str | None = None
    comment: str | None = None
    total: Money
    currency: str
    created_at: datetime
    items: list[OrderItemRead]
    seller: Seller | None = None
    payment_error: str | None = None
    checkout_url: str | None = None


class StatusIn(Schema):
    status: OrderStatus


class PayIn(Schema):
    provider: str
    pay_method: Literal["card", "phone"] = "card"
    wallet_phone: str | None = Field(default=None, max_length=20)


# ---------------------------------------------------------------- helpers
def _sellers(db: DB, club_ids: set[int]) -> dict[int, Seller]:
    if not club_ids:
        return {}
    branches: dict[int, str] = {}
    for b in db.scalars(select(Branch).where(Branch.club_id.in_(club_ids), Branch.is_active.is_(True)).order_by(Branch.id)):
        branches.setdefault(b.club_id, b.address)
    return {
        c.id: Seller(slug=c.slug, name=c.name, phone=c.phone, address=branches.get(c.id))
        for c in db.scalars(select(Club).where(Club.id.in_(club_ids)))
    }


def _public(p: Product, sellers: dict[int, Seller]) -> PublicProduct:
    out = PublicProduct.model_validate({**ProductRead.model_validate(p).model_dump(), "seller": sellers[p.club_id]})
    out.category_label = CATEGORIES.get(p.category, p.category)
    if p.old_price and p.old_price > p.price:
        out.discount_percent = round((1 - float(p.price) / float(p.old_price)) * 100)
    if p.submitted_by is not None and p.submitted_by.role not in (*ADMIN_ROLES, Role.super_admin):
        out.seller_person = public_name(p.submitted_by.full_name)
    return out


def public_name(full_name: str) -> str:
    """«Каримов Алишер» -> «Алишер К.» (privacy on public pages)."""
    parts = full_name.split()
    return f"{parts[1]} {parts[0][0]}." if len(parts) > 1 else parts[0]


def _order_read(db: DB, order: Order, *, with_checkout: bool = False) -> OrderRead:
    out = OrderRead.model_validate(order)
    out.seller = _sellers(db, {order.club_id}).get(order.club_id)
    last = db.scalar(select(OnlineTransaction).where(OnlineTransaction.order_id == order.id).order_by(OnlineTransaction.id.desc()).limit(1))
    if last is not None and not order.is_paid:
        out.payment_error = last.error
        if with_checkout:
            out.checkout_url = pay.checkout_url(last)
    return out


def _live_products():
    return (
        select(Product)
        .join(Club, Club.id == Product.club_id)
        # published = approved by the club + switched on; visible to EVERY club and to guests
        .where(Product.is_active.is_(True), Product.status == ProductStatus.approved, Club.status.in_(LIVE))
    )


# ---------------------------------------------------------------- public catalog
@router.get("/public/shop/categories", summary="Категории товаров с количеством")
def categories(db: DB):
    counts = dict(db.execute(
        select(Product.category, func.count(Product.id)).join(Club, Club.id == Product.club_id)
        .where(Product.is_active.is_(True), Product.status == ProductStatus.approved, Club.status.in_(LIVE)).group_by(Product.category)
    ).all())
    return [{"value": c.value, "label": label, "count": counts.get(c, 0)} for c, label in CATEGORIES.items()]


@router.get("/public/shop/sellers", summary="Клубы-продавцы")
def sellers(db: DB):
    rows = db.execute(
        select(Product.club_id, func.count(Product.id)).join(Club, Club.id == Product.club_id)
        .where(Product.is_active.is_(True), Product.status == ProductStatus.approved, Club.status.in_(LIVE)).group_by(Product.club_id)
    ).all()
    info = _sellers(db, {cid for cid, _ in rows})
    return sorted([{**info[cid].model_dump(), "products": n} for cid, n in rows], key=lambda s: -s["products"])


@router.get("/public/shop/products", response_model=list[PublicProduct], summary="Каталог товаров")
def products(
    db: DB,
    q: str | None = None,
    category: ProductCategory | None = None,
    seller: str | None = Query(None, description="slug клуба"),
    brand: str | None = None,
    price_min: float | None = Query(None, ge=0),
    price_max: float | None = Query(None, ge=0),
    in_stock: bool = False,
    on_sale: bool = False,
    ids: str | None = Query(None, description="id через запятую (избранное, корзина)"),
    sort: Literal["popular", "new", "price_asc", "price_desc"] = "popular",
    limit: int = Query(120, ge=1, le=500),
):
    stmt = _live_products()
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Product.name.ilike(like), Product.brand.ilike(like), Product.description.ilike(like)))
    if category:
        stmt = stmt.where(Product.category == category)
    if seller:
        stmt = stmt.where(Club.slug == seller)
    if brand:
        stmt = stmt.where(func.lower(Product.brand) == brand.lower())
    if price_min is not None:
        stmt = stmt.where(Product.price >= price_min)
    if price_max is not None:
        stmt = stmt.where(Product.price <= price_max)
    if in_stock:
        stmt = stmt.where(Product.stock > 0)
    if on_sale:
        stmt = stmt.where(Product.old_price.is_not(None), Product.old_price > Product.price)
    if ids:
        wanted = [int(x) for x in ids.split(",") if x.strip().isdigit()]
        stmt = stmt.where(Product.id.in_(wanted))
    order = {
        "popular": [Product.sold.desc(), Product.id.desc()],
        "new": [Product.created_at.desc(), Product.id.desc()],
        "price_asc": [Product.price, Product.id],
        "price_desc": [Product.price.desc(), Product.id],
    }[sort]
    items = db.scalars(stmt.order_by(Product.stock == 0, *order).limit(limit)).all()
    info = _sellers(db, {p.club_id for p in items})
    return [_public(p, info) for p in items]


@router.get("/public/shop/brands")
def brands(db: DB):
    return sorted({p.brand for p in db.scalars(_live_products()) if p.brand})


@router.get("/public/shop/products/{product_id}", response_model=PublicProduct)
def product(product_id: int, db: DB):
    p = db.scalar(_live_products().where(Product.id == product_id))
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Товар не найден")
    return _public(p, _sellers(db, {p.club_id}))


@router.get("/public/shop/products/{product_id}/related", response_model=list[PublicProduct], summary="Похожие товары (из всех клубов)")
def related(product_id: int, db: DB, limit: int = Query(8, ge=1, le=24)):
    p = db.scalar(_live_products().where(Product.id == product_id))
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Товар не найден")
    same_cat = db.scalars(
        _live_products().where(Product.category == p.category, Product.id != p.id)
        .order_by(Product.stock == 0, Product.sold.desc()).limit(limit)
    ).all()
    items = list(same_cat)
    if len(items) < limit:  # top up with popular goods of the same seller club
        more = db.scalars(
            _live_products().where(Product.club_id == p.club_id, Product.id != p.id, Product.id.not_in([x.id for x in items] or [0]))
            .order_by(Product.sold.desc()).limit(limit - len(items))
        ).all()
        items += more
    info = _sellers(db, {x.club_id for x in items})
    return [_public(x, info) for x in items]


# ---------------------------------------------------------------- orders (signed-in users only)
# Guests can browse the catalog and fill a cart in the browser; buying needs an account.


def signed_in_buyer(user: Annotated[User | None, Depends(optional_user)] = None) -> User:
    """Runs before the request body is checked, so a guest always gets «Сначала войдите в систему»."""
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Сначала войдите в систему", headers={"WWW-Authenticate": "Bearer"})
    return user


@router.post("/public/shop/orders", response_model=OrderRead, status_code=201, summary="Оформить заказ у одного клуба")
def create_order(
    payload: OrderIn,
    db: DB,
    user: Annotated[User, Depends(signed_in_buyer)],
    idempotency_key: Annotated[str | None, Header()] = None,
):
    key = (idempotency_key or "").strip()[:80] or None
    if key:
        existing = db.scalar(select(Order).where(Order.idempotency_key == key))
        if existing is not None:
            return _order_read(db, existing, with_checkout=True)

    if payload.delivery == DeliveryMethod.courier and not (payload.address or "").strip():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Укажите адрес доставки")
    if payload.payment == OrderPayment.card and not payload.provider:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Выберите способ оплаты картой")

    # merge duplicate lines (same product + size)
    lines: dict[tuple[int, str | None], int] = defaultdict(int)
    for it in payload.items:
        lines[(it.product_id, (it.size or None))] += it.qty

    ids = {pid for pid, _ in lines}
    found = {p.id: p for p in db.scalars(_live_products().where(Product.id.in_(ids)).with_for_update(of=Product))}
    missing = ids - set(found)
    if missing:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Некоторые товары больше не продаются — обновите корзину")
    clubs = {p.club_id for p in found.values()}
    if len(clubs) != 1:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Оформите заказ отдельно у каждого клуба-продавца")
    club = db.get(Club, clubs.pop())

    need: dict[int, int] = defaultdict(int)
    for (pid, size), qty in lines.items():
        p = found[pid]
        if p.sizes and size not in p.sizes:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Выберите размер для «{p.name}»")
        if not p.sizes and size:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, f"У «{p.name}» нет размеров")
        need[pid] += qty
    for pid, qty in need.items():
        if found[pid].stock < qty:
            raise HTTPException(status.HTTP_409_CONFLICT, f"«{found[pid].name}»: в наличии только {found[pid].stock} шт.")

    order = Order(
        club_id=club.id,
        token=secrets.token_urlsafe(18),
        idempotency_key=key,
        user_id=user.id if user else None,
        buyer_name=payload.buyer_name,
        phone=payload.phone,
        email=payload.email,
        delivery=payload.delivery,
        address=payload.address if payload.delivery == DeliveryMethod.courier else None,
        comment=payload.comment,
        payment=payload.payment,
        total=Decimal(0),
        currency=club.currency,
    )
    total = Decimal(0)
    for (pid, size), qty in lines.items():
        p = found[pid]
        p.stock -= qty  # reserve
        order.items.append(OrderItem(product_id=p.id, name=p.name, size=size, price=p.price, qty=qty, image=(p.images or [None])[0]))
        total += Decimal(p.price) * qty
    order.total = total
    db.add(order)
    db.flush()

    if payload.payment == OrderPayment.on_pickup:
        _notify_new_order(db, order)
        db.commit()
        return _order_read(db, order)

    txn = pay.start_order_checkout(db, order, payload.provider, f"order-{order.id}", user, payload.pay_method, payload.wallet_phone)
    db.commit()
    out = _order_read(db, order)
    out.checkout_url = pay.checkout_url(txn)
    return out


def _notify_new_order(db: DB, order: Order) -> None:
    admins = db.scalars(select(User.id).where(User.club_id == order.club_id, User.role.in_(list(ADMIN_ROLES)), User.is_active.is_(True))).all()
    notify(db, club_id=order.club_id, user_ids=admins, kind="order_new", title=f"Новый заказ {order.number}",
           body=f"{order.buyer_name}, {order.phone} · {order.total} {order.currency} · оплата при получении", email=False)
    pay.notify_product_authors(db, order, paid=False)


@router.get("/public/shop/orders/{token}", response_model=OrderRead, summary="Статус заказа по ссылке")
def order_by_token(token: str, db: DB):
    order = db.scalar(select(Order).where(Order.token == token))
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Заказ не найден")
    return _order_read(db, order, with_checkout=True)


@router.post("/public/shop/orders/{token}/pay", response_model=OrderRead, summary="Оплатить заказ картой (повторная попытка)")
def pay_order(token: str, payload: PayIn, db: DB, user: Annotated[User, Depends(signed_in_buyer)],
              idempotency_key: Annotated[str | None, Header()] = None):
    order = db.scalar(select(Order).where(Order.token == token))
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Заказ не найден")
    txn = pay.start_order_checkout(db, order, payload.provider, idempotency_key, user, payload.pay_method, payload.wallet_phone)
    if order.payment != OrderPayment.card:
        order.payment = OrderPayment.card
    db.commit()
    out = _order_read(db, order)
    out.checkout_url = pay.checkout_url(txn)
    return out


@router.get("/public/shop/payment-methods", summary="Способы онлайн-оплаты")
def payment_methods():
    return {"sandbox": settings.PAYMENTS_SANDBOX, "providers": enabled_providers()}


@router.get("/me/orders", response_model=list[OrderRead], summary="Мои покупки")
def my_orders(ctx: MemberCtx, db: DB):
    orders = db.scalars(select(Order).where(Order.user_id == ctx.user.id).order_by(Order.id.desc()).limit(100)).all()
    return [_order_read(db, o, with_checkout=True) for o in orders]


# ---------------------------------------------------------------- members: propose own products
def _admin_ids(db: DB, club_id: int) -> list[int]:
    return list(db.scalars(select(User.id).where(User.club_id == club_id, User.role.in_(list(ADMIN_ROLES)), User.is_active.is_(True))))


def _my_product(db: DB, ctx, product_id: int) -> Product:
    p = get_owned(db, Product, product_id, ctx.club_id, "Товар")
    if p.submitted_by_id != ctx.user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Товар не найден")
    return p


@router.get("/me/products", response_model=list[ProductRead], summary="Мои товары (предложенные мной)")
def my_products(ctx: MemberCtx, db: DB):
    return db.scalars(select(Product).where(Product.club_id == ctx.club_id, Product.submitted_by_id == ctx.user.id)
                      .order_by(Product.id.desc())).all()


@router.post("/me/products", response_model=ProductRead, status_code=201, summary="Предложить товар (уходит на модерацию клуба)")
def submit_product(payload: MemberProductIn, ctx: MemberCtx, db: DB):
    if ctx.role == Role.home_athlete:  # goods are moderated by a club; home athletes have none
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Продавать товары могут участники клубов. Покупать — можно")
    auto = ctx.is_admin  # the owner / manager publishes immediately
    p = Product(**payload.model_dump(), club_id=ctx.club_id, submitted_by_id=ctx.user.id,
                status=ProductStatus.approved if auto else ProductStatus.pending,
                reviewed_by_id=ctx.user.id if auto else None, reviewed_at=now_local() if auto else None)
    db.add(p)
    db.flush()
    if not auto:
        notify(db, club_id=ctx.club_id, user_ids=_admin_ids(db, ctx.club_id), kind="product_submitted",
               title="Новый товар на модерации", body=f"{ctx.user.full_name}: «{p.name}», {p.price} — проверьте в «Магазине клуба»")
    db.commit()
    db.refresh(p)
    return p


@router.patch("/me/products/{product_id}", response_model=ProductRead, summary="Изменить свой товар (снова на модерацию)")
def edit_my_product(product_id: int, payload: ProductUpdate, ctx: MemberCtx, db: DB):
    p = _my_product(db, ctx, product_id)
    data = payload.model_dump(exclude_unset=True)
    for key in ("sizes", "images"):
        if data.get(key) is not None:
            data[key] = [s.strip() for s in data[key] if s and s.strip()]
    for k, v in data.items():
        setattr(p, k, v)
    if not ctx.is_admin:
        # any change by the author is checked again before it reaches buyers
        p.status, p.reject_reason, p.reviewed_at, p.reviewed_by_id = ProductStatus.pending, None, None, None
        notify(db, club_id=ctx.club_id, user_ids=_admin_ids(db, ctx.club_id), kind="product_submitted",
               title="Товар изменён — нужна проверка", body=f"{ctx.user.full_name}: «{p.name}»")
    db.commit()
    db.refresh(p)
    return p


@router.delete("/me/products/{product_id}", status_code=204, summary="Снять свой товар")
def delete_my_product(product_id: int, ctx: MemberCtx, db: DB):
    db.delete(_my_product(db, ctx, product_id))
    db.commit()


# ---------------------------------------------------------------- club admin: products, moderation & orders
@router.get("/shop/products", response_model=list[ProductRead], summary="Товары клуба")
def admin_products(ctx: AdminCtx, db: DB, q: str | None = None, category: ProductCategory | None = None,
                   status_: ProductStatus | None = Query(None, alias="status")):
    stmt = select(Product).where(Product.club_id == ctx.club_id)
    if q:
        stmt = stmt.where(or_(Product.name.ilike(f"%{q}%"), Product.sku.ilike(f"%{q}%"), Product.brand.ilike(f"%{q}%")))
    if category:
        stmt = stmt.where(Product.category == category)
    if status_:
        stmt = stmt.where(Product.status == status_)
    return db.scalars(stmt.order_by(Product.status != ProductStatus.pending, Product.is_active.desc(), Product.name)).all()


@router.post("/shop/products", response_model=ProductRead, status_code=201)
def create_product(payload: ProductIn, ctx: AdminCtx, db: DB):
    p = Product(**payload.model_dump(), club_id=ctx.club_id, submitted_by_id=ctx.user.id, status=ProductStatus.approved,
                reviewed_by_id=ctx.user.id, reviewed_at=now_local())
    db.add(p)
    db.commit()
    db.refresh(p)
    return p


@router.post("/shop/products/{product_id}/approve", response_model=ProductRead, summary="Одобрить товар — он появится в маркетплейсе всех клубов")
def approve_product(product_id: int, ctx: AdminCtx, db: DB):
    p = get_owned(db, Product, product_id, ctx.club_id, "Товар")
    if p.status == ProductStatus.approved:
        raise HTTPException(status.HTTP_409_CONFLICT, "Товар уже опубликован")
    p.status, p.reject_reason, p.reviewed_by_id, p.reviewed_at = ProductStatus.approved, None, ctx.user.id, now_local()
    if p.submitted_by_id and p.submitted_by_id != ctx.user.id:
        notify(db, club_id=ctx.club_id, user_ids=[p.submitted_by_id], kind="product_approved",
               title=f"Товар «{p.name}» опубликован", body="Теперь его видят покупатели всех клубов GrandFit Marketplace.")
    db.commit()
    db.refresh(p)
    return p


@router.post("/shop/products/{product_id}/reject", response_model=ProductRead, summary="Отклонить товар с причиной")
def reject_product(product_id: int, payload: RejectIn, ctx: AdminCtx, db: DB):
    p = get_owned(db, Product, product_id, ctx.club_id, "Товар")
    p.status, p.reject_reason, p.reviewed_by_id, p.reviewed_at = ProductStatus.rejected, payload.reason, ctx.user.id, now_local()
    if p.submitted_by_id and p.submitted_by_id != ctx.user.id:
        notify(db, club_id=ctx.club_id, user_ids=[p.submitted_by_id], kind="product_rejected",
               title=f"Товар «{p.name}» не опубликован", body=f"Причина: {payload.reason}. Исправьте и отправьте снова в «Моих товарах».")
    db.commit()
    db.refresh(p)
    return p


@router.patch("/shop/products/{product_id}", response_model=ProductRead)
def update_product(product_id: int, payload: ProductUpdate, ctx: AdminCtx, db: DB):
    p = get_owned(db, Product, product_id, ctx.club_id, "Товар")
    data = payload.model_dump(exclude_unset=True)
    for key in ("sizes", "images"):
        if key in data and data[key] is not None:
            data[key] = [s.strip() for s in data[key] if s and s.strip()]
    for k, v in data.items():
        setattr(p, k, v)
    db.commit()
    db.refresh(p)
    return p


@router.delete("/shop/products/{product_id}", status_code=204)
def delete_product(product_id: int, ctx: AdminCtx, db: DB):
    db.delete(get_owned(db, Product, product_id, ctx.club_id, "Товар"))  # order lines keep their snapshot
    db.commit()


@router.get("/shop/orders", response_model=list[OrderRead], summary="Заказы клуба")
def admin_orders(ctx: AdminCtx, db: DB, status_: OrderStatus | None = Query(None, alias="status"), q: str | None = None):
    stmt = select(Order).where(Order.club_id == ctx.club_id)
    if status_:
        stmt = stmt.where(Order.status == status_)
    if q:
        stmt = stmt.where(or_(Order.buyer_name.ilike(f"%{q}%"), Order.phone.ilike(f"%{q}%")))
    return [_order_read(db, o) for o in db.scalars(stmt.order_by(Order.id.desc()).limit(300))]


# what an admin may switch an order to
TRANSITIONS = {
    OrderStatus.new: {OrderStatus.ready, OrderStatus.completed, OrderStatus.cancelled},
    OrderStatus.paid: {OrderStatus.ready, OrderStatus.completed, OrderStatus.cancelled},
    OrderStatus.ready: {OrderStatus.completed, OrderStatus.cancelled},
    OrderStatus.completed: set(),
    OrderStatus.cancelled: set(),
}


@router.patch("/shop/orders/{order_id}", response_model=OrderRead, summary="Сменить статус заказа")
def set_order_status(order_id: int, payload: StatusIn, ctx: AdminCtx, db: DB):
    order = get_owned(db, Order, order_id, ctx.club_id, "Заказ")
    new = payload.status
    if new not in TRANSITIONS[order.status]:
        raise HTTPException(status.HTTP_409_CONFLICT, "Такой переход статуса невозможен")
    if new == OrderStatus.cancelled:
        was_paid = order.is_paid
        pay.release_order(db, order)
        if was_paid:  # money back to the buyer is recorded as a refund in finance
            register_payment(db, club_id=order.club_id, amount=Decimal(order.total), method=PaymentMethod.online,
                             kind=PaymentKind.refund, note=f"Возврат · заказ {order.number} отменён", created_by=ctx.user)
    else:
        if new == OrderStatus.completed and not order.is_paid:  # paid at pickup
            pay.mark_order_paid(db, order, method=PaymentMethod.cash, note=f"Маркетплейс · заказ {order.number} · оплата при получении", user=ctx.user)
        order.status = new
        if order.user_id and new in (OrderStatus.ready, OrderStatus.completed):
            notify(db, club_id=order.club_id, user_ids=[order.user_id], kind="order_status",
                   title=f"Заказ {order.number}: {'готов к выдаче' if new == OrderStatus.ready else 'получен'}",
                   body="Спасибо за покупку!" if new == OrderStatus.completed else "Заберите заказ в клубе или ожидайте курьера.")
    db.commit()
    return _order_read(db, order)


@router.get("/shop/summary", summary="Итоги магазина")
def shop_summary(ctx: AdminCtx, db: DB):
    orders = db.scalars(select(Order).where(Order.club_id == ctx.club_id)).all()
    active = [o for o in orders if o.status != OrderStatus.cancelled]
    products_ = db.scalars(select(Product).where(Product.club_id == ctx.club_id)).all()
    return {
        "orders": len(orders),
        "to_process": sum(1 for o in orders if o.status in (OrderStatus.new, OrderStatus.paid)),
        "revenue": float(sum(Decimal(o.total) for o in active if o.is_paid)),
        "products": len(products_),
        "pending": sum(1 for p in products_ if p.status == ProductStatus.pending),
        "low_stock": sum(1 for p in products_ if p.is_active and p.status == ProductStatus.approved and p.stock <= 2),
        "top": [{"name": p.name, "sold": p.sold} for p in sorted(products_, key=lambda p: -p.sold)[:5] if p.sold],
    }
