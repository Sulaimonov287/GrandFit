"""Business rules for athlete subscriptions (абонементы)."""

from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal

from fastapi import HTTPException, status
from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.orm import Session

from app.core.enums import PaymentKind, PaymentMethod, SubscriptionStatus
from app.models import Athlete, Payment, PromoCode, Subscription, Tariff, User
from app.services.notifications import notify

S = SubscriptionStatus


def _bad(msg: str) -> HTTPException:
    return HTTPException(status.HTTP_400_BAD_REQUEST, msg)


def apply_discount(price: Decimal, percent: int) -> Decimal:
    value = Decimal(price) * (Decimal(100 - percent) / Decimal(100))
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def resolve_promo(db: Session, club_id: int, code: str) -> PromoCode:
    promo = db.scalar(
        select(PromoCode).where(
            PromoCode.club_id == club_id,
            func.lower(PromoCode.code) == code.strip().lower(),
            PromoCode.is_active.is_(True),
        )
    )
    if promo is None:
        raise _bad("Промокод не найден")
    if promo.valid_until and promo.valid_until < date.today():
        raise _bad("Срок действия промокода истёк")
    if promo.max_uses is not None and promo.used_count >= promo.max_uses:
        raise _bad("Лимит использований промокода исчерпан")
    return promo


def create_subscription(
    db: Session,
    *,
    club_id: int,
    athlete: Athlete,
    tariff: Tariff,
    start_date: date | None = None,
    promo_code: str | None = None,
    discount_percent: int | None = None,
    auto_renew: bool = False,
    pay_amount: Decimal | None = None,
    pay_method: PaymentMethod = PaymentMethod.cash,
    created_by: User | None = None,
) -> Subscription:
    if not tariff.is_active:
        raise _bad("Тариф не активен")

    discount = 0
    if promo_code:
        promo = resolve_promo(db, club_id, promo_code)
        discount = promo.discount_percent
        promo.used_count += 1
    elif discount_percent:
        discount = discount_percent

    start = start_date or date.today()
    sub = Subscription(
        club_id=club_id,
        athlete_id=athlete.id,
        tariff_id=tariff.id,
        start_date=start,
        end_date=start + timedelta(days=tariff.duration_days - 1),
        visits_total=tariff.visits_count,
        visits_left=tariff.visits_count,
        status=S.active,
        auto_renew=auto_renew,
        price=apply_discount(tariff.price, discount),
        discount_percent=discount,
        paid_amount=Decimal(0),
        promo_code=promo_code.upper() if promo_code else None,
    )
    sub.tariff = tariff
    sub.athlete = athlete
    db.add(sub)
    db.flush()

    if pay_amount:
        register_payment(
            db,
            club_id=club_id,
            amount=Decimal(pay_amount),
            method=pay_method,
            athlete_id=athlete.id,
            subscription=sub,
            note=f"Оплата абонемента «{tariff.name}»",
            created_by=created_by,
        )
    return sub


def register_payment(
    db: Session,
    *,
    club_id: int,
    amount: Decimal,
    method: PaymentMethod,
    kind: PaymentKind = PaymentKind.income,
    athlete_id: int | None = None,
    subscription: Subscription | None = None,
    note: str | None = None,
    created_by: User | None = None,
    paid_at=None,
) -> Payment:
    payment = Payment(
        club_id=club_id,
        athlete_id=athlete_id or (subscription.athlete_id if subscription else None),
        subscription_id=subscription.id if subscription else None,
        amount=amount,
        method=method,
        kind=kind,
        note=note,
        created_by_id=created_by.id if created_by else None,
    )
    if paid_at:
        payment.paid_at = paid_at
    if subscription is not None:
        delta = amount if kind == PaymentKind.income else -amount
        subscription.paid_amount = max(Decimal(0), Decimal(subscription.paid_amount) + delta)
    db.add(payment)
    return payment


def freeze(sub: Subscription, days: int) -> Subscription:
    if sub.status != S.active:
        raise _bad("Заморозить можно только активный абонемент")
    available = sub.tariff.freeze_days_allowed - sub.freeze_days_used
    if days > available:
        raise _bad(f"Доступно дней заморозки: {max(available, 0)}")
    today = date.today()
    sub.status = S.frozen
    sub.frozen_from = today
    sub.frozen_until = today + timedelta(days=days - 1)
    sub.end_date = sub.end_date + timedelta(days=days)
    sub.freeze_days_used += days
    return sub


def unfreeze(sub: Subscription) -> Subscription:
    if sub.status != S.frozen:
        raise _bad("Абонемент не заморожен")
    today = date.today()
    if sub.frozen_until and sub.frozen_until >= today:
        unused = (sub.frozen_until - today).days + 1
        sub.end_date -= timedelta(days=unused)
        sub.freeze_days_used = max(0, sub.freeze_days_used - unused)
    sub.status = S.active
    sub.frozen_from = sub.frozen_until = None
    return sub


def extend(sub: Subscription, days: int, visits: int) -> Subscription:
    if sub.status == S.cancelled:
        raise _bad("Абонемент отменён")
    sub.end_date += timedelta(days=days)
    if visits and sub.visits_left is not None:
        sub.visits_left += visits
        sub.visits_total = (sub.visits_total or 0) + visits
    if sub.status == S.expired and is_usable_on(sub, date.today()):
        sub.status = S.active
    sub.expiry_notified = False
    return sub


def cancel(db: Session, sub: Subscription, refund: Decimal, method: PaymentMethod, reason: str | None, user: User):
    if sub.status == S.cancelled:
        raise _bad("Абонемент уже отменён")
    if refund > sub.paid_amount:
        raise _bad("Сумма возврата превышает оплаченную")
    sub.status = S.cancelled
    sub.auto_renew = False
    if refund > 0:
        register_payment(
            db,
            club_id=sub.club_id,
            amount=refund,
            method=method,
            kind=PaymentKind.refund,
            subscription=sub,
            note=f"Возврат: {reason or 'отмена абонемента'}",
            created_by=user,
        )
    return sub


def is_usable_on(sub: Subscription, day: date) -> bool:
    return sub.start_date <= day <= sub.end_date and (sub.visits_left is None or sub.visits_left > 0)


def find_usable(db: Session, athlete_id: int, day: date, direction_id: int | None) -> Subscription | None:
    """Active subscription that can pay for a visit. Earliest-expiring first (fair usage)."""
    stmt = (
        select(Subscription)
        .join(Tariff)
        .where(
            Subscription.athlete_id == athlete_id,
            Subscription.status == S.active,
            Subscription.start_date <= day,
            Subscription.end_date >= day,
            or_(Subscription.visits_left.is_(None), Subscription.visits_left > 0),
        )
        .order_by(Subscription.end_date)
    )
    if direction_id is not None:
        stmt = stmt.where(or_(Tariff.direction_id.is_(None), Tariff.direction_id == direction_id))
    return db.scalars(stmt).first()


# ----------------------------------------------------------------- background
def refresh_statuses(db: Session, club_id: int | None = None) -> None:
    """Unfreeze finished freezes and expire outdated / used-up subscriptions."""
    today = date.today()
    scope = [Subscription.club_id == club_id] if club_id else []
    db.execute(
        update(Subscription)
        .where(*scope, Subscription.status == S.frozen, Subscription.frozen_until < today)
        .values(status=S.active, frozen_from=None, frozen_until=None)
    )
    db.execute(
        update(Subscription)
        .where(
            *scope,
            Subscription.status == S.active,
            Subscription.auto_renew.is_(False),
            or_(
                Subscription.end_date < today,
                and_(Subscription.visits_left.is_not(None), Subscription.visits_left <= 0),
            ),
        )
        .values(status=S.expired)
    )


def process_auto_renew(db: Session) -> int:
    today = date.today()
    subs = db.scalars(
        select(Subscription).where(
            Subscription.status == S.active,
            Subscription.auto_renew.is_(True),
            Subscription.end_date < today,
        )
    ).all()
    for old in subs:
        old.status = S.expired
        old.auto_renew = False
        new = create_subscription(
            db,
            club_id=old.club_id,
            athlete=old.athlete,
            tariff=old.tariff,
            start_date=max(old.end_date + timedelta(days=1), today),
            discount_percent=old.discount_percent,
            auto_renew=True,
        )
        notify(
            db,
            club_id=old.club_id,
            athlete=old.athlete,
            kind="subscription_renewed",
            title="Абонемент продлён автоматически",
            body=f"«{old.tariff.name}» до {new.end_date:%d.%m.%Y}. К оплате: {new.price}",
        )
    return len(subs)


def notify_expiring(db: Session, days_before: int = 3) -> int:
    today = date.today()
    subs = db.scalars(
        select(Subscription).where(
            Subscription.status == S.active,
            Subscription.expiry_notified.is_(False),
            or_(
                Subscription.end_date <= today + timedelta(days=days_before),
                and_(Subscription.visits_left.is_not(None), Subscription.visits_left <= 1),
            ),
        )
    ).all()
    for sub in subs:
        if sub.visits_left is not None and sub.visits_left <= 1:
            body = f"Осталось занятий: {sub.visits_left}"
        else:
            body = f"Абонемент «{sub.tariff.name}» действует до {sub.end_date:%d.%m.%Y}"
        notify(
            db,
            club_id=sub.club_id,
            athlete=sub.athlete,
            kind="subscription_expiring",
            title="Абонемент скоро закончится",
            body=body,
        )
        sub.expiry_notified = True
    return len(subs)
