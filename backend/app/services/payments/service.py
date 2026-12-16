"""
Online payment flow: checkout -> provider page -> signed webhook -> fulfilment.

Guarantees
* Idempotent checkout: the same (user, Idempotency-Key) returns the same transaction.
* Idempotent webhook: an event is applied at most once (dedup by provider event_id and by
  transaction status), so a provider retrying the callback never creates a second subscription.
* Signature check (HMAC-SHA256) before anything is read from the payload.
* Amount and currency of the callback must match the transaction.
* Every step is written to the PaymentEvent journal.
"""

import json
import hashlib
import hmac
import logging
import re
import secrets
import uuid
from datetime import date, timedelta
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, object_session

from app.core.config import settings
from app.core.enums import ADMIN_ROLES, OrderStatus, PaymentMethod, TxnPurpose, TxnStatus
from app.models import Athlete, Club, OnlineTransaction, Order, Payment, PaymentEvent, Product, PromoCode, Subscription, Tariff, User
from app.models.base import now_local
from app.services.notifications import notify
from app.services.payments.providers import REGISTRY, Provider, ProviderError, get_provider
from app.services.subscriptions import apply_discount, create_subscription, register_payment, resolve_promo

log = logging.getLogger("grandfit.payments")


def _bad(msg: str, code: int = status.HTTP_400_BAD_REQUEST) -> HTTPException:
    return HTTPException(code, msg)


# ---------------------------------------------------------------- cards
BRANDS = [
    ("korti_milli", "Корти Милли", re.compile(r"^9762")),
    ("humo", "Humo", re.compile(r"^9860")),
    ("uzcard", "UzCard", re.compile(r"^8600")),
    ("mir", "Мир", re.compile(r"^220[0-4]")),
    ("visa", "Visa", re.compile(r"^4")),
    ("mastercard", "Mastercard", re.compile(r"^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d\d|27[01]\d|2720)")),
    ("unionpay", "UnionPay", re.compile(r"^62")),
]
BRAND_NAMES = {code: name for code, name, _ in BRANDS}


def card_digits(pan: str) -> str:
    return re.sub(r"\D", "", pan or "")


def luhn_ok(pan: str) -> bool:
    digits = [int(d) for d in card_digits(pan)][::-1]
    if not 13 <= len(digits) <= 19:
        return False
    total = sum(d if i % 2 == 0 else (d * 2 - 9 if d * 2 > 9 else d * 2) for i, d in enumerate(digits))
    return total % 10 == 0


def detect_brand(pan: str) -> str | None:
    digits = card_digits(pan)
    return next((code for code, _, rx in BRANDS if rx.match(digits)), None)


def mask_card(pan: str) -> str:
    d = card_digits(pan)
    return f"{d[:4]} •••• {d[-4:]}"


# ---------------------------------------------------------------- journal
def journal(db: Session, txn: OnlineTransaction | None, provider: str, kind: str, message: str | None = None,
            payload: dict | None = None, event_id: str | None = None, club_id: int | None = None) -> None:
    db.add(PaymentEvent(
        club_id=txn.club_id if txn else club_id,
        transaction_id=txn.id if txn else None,
        provider=provider,
        kind=kind,
        event_id=event_id,
        message=(message or "")[:500] or None,
        payload=payload or {},
    ))
    log.info("payment[%s] %s txn=%s %s", provider, kind, txn.id if txn else None, message or "")


# ---------------------------------------------------------------- checkout
def club_accepts_online(db: Session, club_id: int) -> bool:  # noqa: ARG001 — per-club switch can be added here
    return any(p.enabled for p in REGISTRY.values())


def _provider_or_400(provider_code: str) -> Provider:
    try:
        provider = get_provider(provider_code)
    except ProviderError as exc:
        raise _bad(str(exc)) from exc
    if not provider.enabled:
        raise _bad(f"Оплата через {provider.info.name} сейчас недоступна")
    return provider


def normalize_phone(phone: str | None) -> str | None:
    """Tajik mobile number -> +992XXXXXXXXX (9 digits after the country code)."""
    digits = re.sub(r"\D", "", phone or "")
    if not digits:
        return None
    if digits.startswith("992") and len(digits) == 12:
        digits = digits[3:]
    if len(digits) != 9:
        raise _bad("Номер телефона: 9 цифр после +992, например +992 93 123 45 67")
    return f"+992{digits}"


def mask_phone(phone: str) -> str:
    d = phone.removeprefix("+992")
    return f"+992 {d[:2]} ••• {d[-4:-2]} {d[-2:]}"


def _pay_method(provider: Provider, pay_method: str | None, phone: str | None, fallback_phone: str | None) -> tuple[str, str | None]:
    method = pay_method or "card"
    if method not in provider.methods:
        raise _bad(f"{provider.info.name}: оплата по номеру телефона недоступна" if method == "phone" else "Неизвестный способ оплаты")
    payer_phone = normalize_phone(phone)
    if payer_phone is None and fallback_phone:
        try:
            payer_phone = normalize_phone(fallback_phone)
        except HTTPException:
            payer_phone = None
    if method == "phone" and provider.mode == "live" and not payer_phone:
        raise _bad(f"Укажите номер телефона, привязанный к {provider.info.wallet}")
    return method, payer_phone


def new_checkout_token() -> str:
    return secrets.token_hex(16)  # alphanumeric: banks (Alif) require it for orderId


def callback_url(provider_code: str) -> str:
    return f"{settings.PUBLIC_URL.rstrip('/')}{settings.API_PREFIX}/payments/webhook/{provider_code}"


def return_url(txn: OnlineTransaction, absolute: bool = False) -> str:
    path = f"/cabinet?payment={txn.id}"
    db = object_session(txn)
    if txn.purpose == TxnPurpose.order and txn.order_id and db is not None:
        order = db.get(Order, txn.order_id)
        if order is not None:
            path = f"/market/order/{order.token}"
    return f"{settings.PUBLIC_URL.rstrip('/')}{path}" if absolute else path


def _open_checkout(db: Session, txn: OnlineTransaction, provider: Provider) -> OnlineTransaction:
    db.add(txn)
    db.flush()
    try:
        url = provider.create_checkout(txn)
    except ProviderError as exc:
        txn.status, txn.error = TxnStatus.failed, str(exc)[:300]
        journal(db, txn, provider.code, "checkout_error", str(exc))
        db.commit()
        raise _bad(str(exc), status.HTTP_502_BAD_GATEWAY) from exc
    journal(db, txn, provider.code, "checkout_created", f"{txn.amount} {txn.currency} · {txn.description}", {"checkout_url": url, "mode": provider.mode})
    return txn


def start_order_checkout(db: Session, order: Order, provider_code: str, idempotency_key: str | None, user: User | None,
                         pay_method: str | None = None, phone: str | None = None) -> OnlineTransaction:
    """Online payment of a marketplace order. Re-using the key (or an open payment) returns the same transaction."""
    provider = _provider_or_400(provider_code)
    method, payer_phone = _pay_method(provider, pay_method, phone, order.phone)
    if order.is_paid or order.status == OrderStatus.cancelled:
        raise _bad("Заказ уже оплачен или отменён", status.HTTP_409_CONFLICT)
    key = (idempotency_key or "").strip()[:80] or f"order-{order.id}-{uuid.uuid4().hex}"
    existing = db.scalar(select(OnlineTransaction).where(OnlineTransaction.order_id == order.id, OnlineTransaction.idempotency_key == key))
    if existing is not None:
        return existing
    pending = db.scalar(select(OnlineTransaction).where(
        OnlineTransaction.order_id == order.id, OnlineTransaction.status == TxnStatus.pending, OnlineTransaction.provider == provider.code,
        OnlineTransaction.pay_method == method, OnlineTransaction.expires_at > now_local(),
    ))
    if pending is not None:
        return pending
    txn = OnlineTransaction(
        club_id=order.club_id,
        user_id=user.id if user else None,
        purpose=TxnPurpose.order,
        order_id=order.id,
        description=f"Заказ {order.number} · {sum(i.qty for i in order.items)} шт.",
        provider=provider.code,
        pay_method=method,
        payer_phone=payer_phone,
        amount=order.total,
        currency=order.currency,
        idempotency_key=key,
        checkout_token=new_checkout_token(),
        expires_at=now_local() + timedelta(minutes=settings.PAYMENT_CHECKOUT_TTL_MINUTES),
    )
    return _open_checkout(db, txn, provider)


def quote_subscription(db: Session, club_id: int, tariff: Tariff, promo_code: str | None) -> tuple[Decimal, int, str | None]:
    """Price to pay now: tariff price with the promo discount (promo is consumed only after payment)."""
    discount, code = 0, None
    if promo_code and promo_code.strip():
        promo = resolve_promo(db, club_id, promo_code)
        discount, code = promo.discount_percent, promo.code.upper()
    return apply_discount(tariff.price, discount), discount, code


def start_checkout(
    db: Session,
    *,
    club_id: int,
    user: User,
    athlete: Athlete,
    provider_code: str,
    purpose: TxnPurpose,
    idempotency_key: str | None,
    tariff: Tariff | None = None,
    subscription: Subscription | None = None,
    amount: Decimal | None = None,
    promo_code: str | None = None,
    pay_method: str | None = None,
    phone: str | None = None,
) -> OnlineTransaction:
    provider = _provider_or_400(provider_code)
    method, payer_phone = _pay_method(provider, pay_method, phone, user.phone)
    if not club_accepts_online(db, club_id):
        raise _bad("Клуб пока не принимает онлайн-оплату", status.HTTP_403_FORBIDDEN)

    key = (idempotency_key or "").strip()[:80] or uuid.uuid4().hex
    existing = db.scalar(select(OnlineTransaction).where(OnlineTransaction.user_id == user.id, OnlineTransaction.idempotency_key == key))
    if existing is not None:
        return existing  # same request repeated (double click, network retry) -> same payment

    discount = 0
    if purpose == TxnPurpose.subscription:
        if tariff is None or tariff.club_id != club_id or not tariff.is_active:
            raise _bad("Тариф недоступен")
        amount, discount, promo_code = quote_subscription(db, club_id, tariff, promo_code)
        description = f"Абонемент «{tariff.name}» · {athlete.full_name}"
    else:
        if subscription is None or subscription.athlete_id != athlete.id:
            raise _bad("Абонемент не найден")
        debt = subscription.debt
        if debt <= 0:
            raise _bad("По этому абонементу нет долга")
        amount = Decimal(amount if amount is not None else debt).quantize(Decimal("0.01"))
        if amount <= 0 or amount > debt:
            raise _bad(f"Сумма должна быть от 0.01 до {debt}")
        description = f"Оплата долга · «{subscription.tariff.name}» · {athlete.full_name}"
        promo_code = None

    if amount <= 0:
        raise _bad("Сумма к оплате равна нулю — оформите абонемент на рецепции")

    club = db.get(Club, club_id)
    txn = OnlineTransaction(
        club_id=club_id,
        user_id=user.id,
        athlete_id=athlete.id,
        purpose=purpose,
        tariff_id=tariff.id if tariff else subscription.tariff_id,
        subscription_id=subscription.id if subscription else None,
        promo_code=promo_code,
        discount_percent=discount,
        description=description,
        provider=provider.code,
        pay_method=method,
        payer_phone=payer_phone,
        amount=amount,
        currency=club.currency if club else "TJS",
        status=TxnStatus.pending,
        idempotency_key=key,
        checkout_token=new_checkout_token(),
        expires_at=now_local() + timedelta(minutes=settings.PAYMENT_CHECKOUT_TTL_MINUTES),
    )
    return _open_checkout(db, txn, provider)


def checkout_url(txn: OnlineTransaction) -> str | None:
    if txn.status != TxnStatus.pending:
        return None
    try:
        return get_provider(txn.provider).create_checkout(txn)
    except ProviderError:
        return None


# ---------------------------------------------------------------- webhook
def handle_webhook(db: Session, provider_code: str, raw_body: bytes, headers: dict) -> tuple[int, dict]:
    """Returns (http_status, body). Always commits the journal.
    `headers` keys are lower-case. The provider adapter verifies its own signature scheme."""
    try:
        provider = get_provider(provider_code)
    except ProviderError:
        return 404, {"detail": "unknown provider"}

    try:
        data = provider.parse_callback(raw_body, headers)
    except ProviderError as exc:
        journal(db, None, provider.code, "signature_invalid", str(exc), {"body": raw_body[:500].decode(errors="replace")})
        db.commit()
        return 401, {"detail": "invalid signature"}

    try:
        token = str(data["transaction_id"])
        event_id = str(data.get("event_id") or "")
        new_status = str(data["status"])
        amount = Decimal(str(data["amount"]))
        currency = str(data.get("currency") or "")
    except (ValueError, KeyError, TypeError) as exc:
        journal(db, None, provider.code, "bad_payload", f"{type(exc).__name__}: {exc}")
        db.commit()
        return 400, {"detail": "bad payload"}

    txn = db.scalar(
        select(OnlineTransaction).where(OnlineTransaction.checkout_token == token, OnlineTransaction.provider == provider.code).with_for_update(of=OnlineTransaction)
    )
    if txn is None:
        journal(db, None, provider.code, "unknown_transaction", token, data, event_id or None)
        db.commit()
        return 404, {"detail": "transaction not found"}

    if event_id and db.scalar(
        select(func.count(PaymentEvent.id)).where(PaymentEvent.provider == provider.code, PaymentEvent.event_id == event_id, PaymentEvent.kind == "webhook")
    ):
        journal(db, txn, provider.code, "duplicate", f"Повтор события {event_id} — пропущено", data)
        db.commit()
        return 200, {"status": txn.status.value, "duplicate": True}

    journal(db, txn, provider.code, "webhook", f"status={new_status}", data, event_id or None)

    late_payment = txn.status in (TxnStatus.cancelled, TxnStatus.failed) and new_status == "paid"
    if txn.status != TxnStatus.pending and not late_payment:
        journal(db, txn, provider.code, "duplicate", f"Транзакция уже в статусе {txn.status.value}")
        db.commit()
        return 200, {"status": txn.status.value, "duplicate": True}
    if late_payment:  # money was taken after our checkout timed out — it must still be honoured
        journal(db, txn, provider.code, "late_payment", f"Оплата пришла после статуса {txn.status.value}")
        txn.status = TxnStatus.pending

    if amount != Decimal(txn.amount) or (currency and currency != txn.currency):
        journal(db, txn, provider.code, "amount_mismatch", f"Ожидалось {txn.amount} {txn.currency}, пришло {amount} {currency}", data)
        db.commit()
        return 400, {"detail": "amount mismatch"}

    txn.provider_txn_id = data.get("provider_txn_id") or txn.provider_txn_id
    txn.card_mask = data.get("card_mask") or txn.card_mask
    txn.card_brand = data.get("card_brand") or txn.card_brand

    if new_status == "pending":
        journal(db, txn, provider.code, "pending", "Банк ещё обрабатывает платёж")
    elif new_status == "paid":
        fulfil(db, txn)
    elif new_status in ("failed", "declined"):
        txn.status = TxnStatus.failed
        txn.error = (data.get("error") or "Платёж отклонён банком")[:300]
        journal(db, txn, provider.code, "failed", txn.error)
    elif new_status == "cancelled":
        txn.status = TxnStatus.cancelled
        journal(db, txn, provider.code, "cancelled", "Клиент отменил оплату")
    db.commit()
    return 200, {"status": txn.status.value}


def fulfil(db: Session, txn: OnlineTransaction) -> None:
    """Money received: create the subscription / settle the debt / mark the order paid, and record the payment."""
    if txn.purpose == TxnPurpose.order:
        fulfil_order(db, txn)
        return
    athlete = db.get(Athlete, txn.athlete_id) if txn.athlete_id else None
    payer = db.get(User, txn.user_id) if txn.user_id else None
    txn.status = TxnStatus.paid
    txn.paid_at = now_local()
    note = f"Онлайн · {get_provider(txn.provider).info.name}" + (f" · {txn.card_mask}" if txn.card_mask else "")
    try:
        if txn.purpose == TxnPurpose.subscription:
            tariff = db.get(Tariff, txn.tariff_id)
            sub = create_subscription(db, club_id=txn.club_id, athlete=athlete, tariff=tariff, discount_percent=txn.discount_percent)
            sub.price = txn.amount  # the price the client saw at checkout
            sub.promo_code = txn.promo_code
            if txn.promo_code:
                db.execute(
                    update(PromoCode)
                    .where(PromoCode.club_id == txn.club_id, func.upper(PromoCode.code) == txn.promo_code)
                    .values(used_count=PromoCode.used_count + 1)
                )
            txn.subscription_id = sub.id
            title, body = "Абонемент оплачен", f"«{tariff.name}» до {sub.end_date:%d.%m.%Y}. Сумма: {txn.amount} {txn.currency}"
        else:
            sub = db.get(Subscription, txn.subscription_id)
            title, body = "Оплата получена", f"{txn.amount} {txn.currency} за «{sub.tariff.name}»"
        payment = register_payment(db, club_id=txn.club_id, amount=Decimal(txn.amount), method=PaymentMethod.online,
                                   subscription=sub, note=note, created_by=payer)
    except HTTPException as exc:  # e.g. tariff switched off between checkout and payment
        payment = register_payment(db, club_id=txn.club_id, amount=Decimal(txn.amount), method=PaymentMethod.online,
                                   athlete_id=txn.athlete_id, note=f"{note} · требует ручной обработки", created_by=payer)
        txn.error = f"Оплачено, но не оформлено: {exc.detail}"[:300]
        journal(db, txn, txn.provider, "fulfil_failed", txn.error)
        title, body = "Оплата получена", "Администратор клуба оформит абонемент вручную"
    db.flush()
    txn.payment_id = payment.id
    journal(db, txn, txn.provider, "paid", f"{txn.amount} {txn.currency} · платёж #{payment.id}")
    if athlete is not None:
        notify(db, club_id=txn.club_id, athlete=athlete, user_ids=[txn.user_id] if txn.user_id else [], kind="payment_success", title=title, body=body)
    admins = db.scalars(select(User.id).where(User.club_id == txn.club_id, User.role.in_(list(ADMIN_ROLES)), User.is_active.is_(True))).all()
    notify(db, club_id=txn.club_id, user_ids=admins, kind="payment_received", title=f"Онлайн-оплата {txn.amount} {txn.currency}",
           body=txn.description, email=False)


def mark_order_paid(db: Session, order: Order, *, method: PaymentMethod, note: str, user: User | None = None) -> Payment:
    """Order money is in: payment goes to the club's finance, products count as sold."""
    order.is_paid = True
    if order.status == OrderStatus.new:
        order.status = OrderStatus.paid
    payment = register_payment(db, club_id=order.club_id, amount=Decimal(order.total), method=method, note=note, created_by=user)
    db.flush()
    order.payment_id = payment.id
    for item in order.items:
        product = db.get(Product, item.product_id) if item.product_id else None
        if product is not None:
            product.sold += item.qty
    return payment


def fulfil_order(db: Session, txn: OnlineTransaction) -> None:
    order = db.get(Order, txn.order_id)
    txn.status = TxnStatus.paid
    txn.paid_at = now_local()
    provider = get_provider(txn.provider).info.name
    if order is None or order.status == OrderStatus.cancelled or order.is_paid:
        # paid for an order that can no longer be served -> money must be returned manually
        payment = register_payment(db, club_id=txn.club_id, amount=Decimal(txn.amount), method=PaymentMethod.online,
                                   note=f"Онлайн · {provider} · заказ отменён/уже оплачен — оформить возврат")
        db.flush()
        txn.payment_id = payment.id
        txn.error = "Заказ отменён или уже оплачен — нужен возврат клиенту"
        journal(db, txn, txn.provider, "fulfil_failed", txn.error)
        return
    payment = mark_order_paid(db, order, method=PaymentMethod.online,
                              note=f"Маркетплейс · заказ {order.number} · {provider}" + (f" · {txn.card_mask}" if txn.card_mask else ""))
    txn.payment_id = payment.id
    journal(db, txn, txn.provider, "paid", f"{txn.amount} {txn.currency} · заказ {order.number} · платёж #{payment.id}")
    admins = db.scalars(select(User.id).where(User.club_id == order.club_id, User.role.in_(list(ADMIN_ROLES)), User.is_active.is_(True))).all()
    notify(db, club_id=order.club_id, user_ids=admins, kind="order_paid", title=f"Новый оплаченный заказ {order.number}",
           body=f"{order.buyer_name}, {order.phone} · {order.total} {order.currency}", email=False)
    if order.user_id:
        notify(db, club_id=order.club_id, user_ids=[order.user_id], kind="order_paid", title=f"Заказ {order.number} оплачен",
               body="Клуб начал собирать заказ. Статус — в разделе «Мои покупки».")
    notify_product_authors(db, order, paid=True)


def notify_product_authors(db: Session, order: Order, *, paid: bool) -> None:
    """Members who published an item learn that it was bought (the club hands it over)."""
    by_author: dict[int, list[str]] = {}
    for item in order.items:
        product = db.get(Product, item.product_id) if item.product_id else None
        author = product.submitted_by if product is not None else None
        if author is None or author.role in ADMIN_ROLES:
            continue
        by_author.setdefault(author.id, []).append(f"{item.name}{f' ({item.size})' if item.size else ''} × {item.qty}")
    for user_id, lines in by_author.items():
        notify(db, club_id=order.club_id, user_ids=[user_id], kind="product_sold",
               title=f"Ваш товар купили — заказ {order.number}",
               body=("Оплачено онлайн. " if paid else "Оплата при получении. ") + "; ".join(lines))


def release_order(db: Session, order: Order) -> None:
    """Cancel an order and put reserved units back on the shelf."""
    if order.status == OrderStatus.cancelled:
        return
    order.status = OrderStatus.cancelled
    for item in order.items:
        product = db.get(Product, item.product_id) if item.product_id else None
        if product is not None:
            product.stock += item.qty
            if order.is_paid:
                product.sold = max(0, product.sold - item.qty)


ORDER_HOLD_HOURS = 24


def expire_unpaid_orders(db: Session) -> int:
    """Card orders nobody paid within 24h are cancelled so the goods return to stock."""
    from app.core.enums import OrderPayment

    limit = now_local() - timedelta(hours=ORDER_HOLD_HOURS)
    stale = db.scalars(select(Order).where(Order.status == OrderStatus.new, Order.is_paid.is_(False),
                                           Order.payment == OrderPayment.card, Order.created_at < limit)).all()
    for order in stale:
        release_order(db, order)
    return len(stale)


# ---------------------------------------------------------------- sandbox (test payment page acts as the bank)
DECLINES = {"0002": "Недостаточно средств на карте", "0010": "Карта заблокирована банком", "0028": "Банк отклонил операцию"}


def _sandbox_guard(db: Session, txn: OnlineTransaction) -> Provider:
    provider: Provider = get_provider(txn.provider)
    if provider.mode != "sandbox":
        raise _bad("Тестовая оплата отключена", status.HTTP_403_FORBIDDEN)
    if txn.status != TxnStatus.pending:
        raise _bad("Платёж уже обработан", status.HTTP_409_CONFLICT)
    if txn.expires_at < now_local():
        txn.status = TxnStatus.cancelled
        journal(db, txn, txn.provider, "expired", "Срок оплаты истёк")
        db.commit()
        raise _bad("Время на оплату истекло — начните заново", status.HTTP_410_GONE)
    return provider


def _sandbox_callback(db: Session, txn: OnlineTransaction, provider: Provider, *, decline: str | None, mask: str, brand: str) -> tuple[int, dict]:
    payload = {
        "event_id": f"sbx_{uuid.uuid4().hex}",
        "transaction_id": txn.checkout_token,
        "provider_txn_id": f"{txn.provider.upper()}-{secrets.token_hex(6).upper()}",
        "status": "failed" if decline else "paid",
        "amount": str(txn.amount),
        "currency": txn.currency,
        "card_mask": mask,
        "card_brand": brand,
        "error": decline,
    }
    body = json.dumps(payload, ensure_ascii=False).encode()
    # exactly what the bank would do: signed callback into our webhook handler
    return handle_webhook(db, txn.provider, body, {"x-signature": provider.sign(body)})


# ---------- pay by phone number (wallet): the bank sends a one-time code by SMS / push
WALLET_DECLINES = {"0000": "Недостаточно средств в кошельке", "1111": "Кошелёк заблокирован"}


def sandbox_otp(txn: OnlineTransaction, phone: str) -> str:
    """Deterministic 4-digit test code for (payment, phone) — the sandbox shows it instead of sending an SMS."""
    digest = hmac.new(settings.SECRET_KEY.encode(), f"otp:{txn.checkout_token}:{phone}".encode(), hashlib.sha256).hexdigest()
    return f"{int(digest, 16) % 10000:04d}"


def sandbox_phone_start(db: Session, txn: OnlineTransaction, phone: str) -> dict:
    provider = _sandbox_guard(db, txn)
    if "phone" not in provider.methods:
        raise _bad(f"{provider.info.name}: оплата по номеру телефона недоступна")
    normalized = normalize_phone(phone)
    if normalized is None:
        raise _bad("Укажите номер телефона")
    txn.payer_phone = normalized
    txn.pay_method = "phone"
    journal(db, txn, txn.provider, "otp_sent", f"Код подтверждения отправлен на {mask_phone(normalized)} ({provider.info.wallet})")
    db.commit()
    return {"phone": mask_phone(normalized), "wallet": provider.info.wallet, "test_code": sandbox_otp(txn, normalized)}


def sandbox_phone_confirm(db: Session, txn: OnlineTransaction, code: str) -> tuple[int, dict]:
    provider = _sandbox_guard(db, txn)
    if not txn.payer_phone or txn.pay_method != "phone":
        raise _bad("Сначала запросите код подтверждения")
    if not hmac.compare_digest((code or "").strip(), sandbox_otp(txn, txn.payer_phone)):
        journal(db, txn, txn.provider, "otp_invalid", "Неверный код подтверждения")
        db.commit()
        raise _bad("Неверный код из SMS")
    decline = WALLET_DECLINES.get(txn.payer_phone[-4:])
    return _sandbox_callback(db, txn, provider, decline=decline, mask=mask_phone(txn.payer_phone), brand=provider.info.wallet)


def sandbox_pay(db: Session, txn: OnlineTransaction, *, pan: str, exp: str, cvc: str) -> tuple[int, dict]:
    provider = _sandbox_guard(db, txn)
    digits = card_digits(pan)
    if not luhn_ok(digits):
        raise _bad("Неверный номер карты")
    if not re.fullmatch(r"(0[1-9]|1[0-2])/\d{2}", exp or ""):
        raise _bad("Срок действия в формате ММ/ГГ")
    month, year = int(exp[:2]), 2000 + int(exp[3:])
    today = date.today()
    if (year, month) < (today.year, today.month):
        raise _bad("Срок действия карты истёк")
    if not re.fullmatch(r"\d{3,4}", cvc or ""):
        raise _bad("CVC — 3 цифры с обратной стороны карты")
    brand = detect_brand(digits)
    if brand not in provider.info.cards:
        accepted = ", ".join(BRAND_NAMES.get(c, c) for c in provider.info.cards)
        raise _bad(f"{provider.info.name} принимает: {accepted}")

    txn.pay_method = "card"
    return _sandbox_callback(db, txn, provider, decline=DECLINES.get(digits[-4:]), mask=mask_card(digits), brand=BRAND_NAMES.get(brand, brand))


def sandbox_cancel(db: Session, txn: OnlineTransaction) -> None:
    if txn.status == TxnStatus.pending:
        txn.status = TxnStatus.cancelled
        journal(db, txn, txn.provider, "cancelled", "Клиент отменил оплату на платёжной странице")
        db.commit()


# ---------------------------------------------------------------- maintenance
def expire_stale(db: Session) -> int:
    stale = db.scalars(select(OnlineTransaction).where(OnlineTransaction.status == TxnStatus.pending, OnlineTransaction.expires_at < now_local())).all()
    for txn in stale:
        txn.status = TxnStatus.cancelled
        journal(db, txn, txn.provider, "expired", "Срок оплаты истёк")
    expire_unpaid_orders(db)
    return len(stale)


def reconcile(db: Session, club_id: int) -> dict:
    """Сверка: our transactions vs recorded payments (and the provider, for live providers)."""
    expired = expire_stale(db)
    issues: list[dict] = []
    txns = db.scalars(select(OnlineTransaction).where(OnlineTransaction.club_id == club_id)).all()
    for t in txns:
        if t.status == TxnStatus.paid:
            p = db.get(Payment, t.payment_id) if t.payment_id else None
            if p is None:
                issues.append({"transaction_id": t.id, "problem": "Оплачено у провайдера, но нет платежа в кассе"})
            elif Decimal(p.amount) != Decimal(t.amount):
                issues.append({"transaction_id": t.id, "problem": f"Сумма платежа {p.amount} ≠ {t.amount}"})
            if t.error:
                issues.append({"transaction_id": t.id, "problem": t.error})
        provider = get_provider(t.provider)
        if provider.mode == "live" and t.status in (TxnStatus.pending, TxnStatus.paid):
            try:
                remote = provider.fetch_status(t)
            except ProviderError as exc:
                issues.append({"transaction_id": t.id, "problem": str(exc)})
                continue
            if not remote or remote.get("status") in ("not_found", t.status.value):
                continue
            if remote["status"] == "paid" and t.status == TxnStatus.pending and Decimal(remote.get("amount") or 0) == Decimal(t.amount):
                # the bank has the money but its callback never reached us -> complete it now
                t.provider_txn_id = remote.get("provider_txn_id") or t.provider_txn_id
                journal(db, t, t.provider, "reconciled_paid", "Оплата найдена у провайдера при сверке (callback не дошёл)")
                fulfil(db, t)
                continue
            issues.append({"transaction_id": t.id, "problem": f"У провайдера статус {remote.get('status')}, у нас {t.status.value}"})
    paid = [t for t in txns if t.status == TxnStatus.paid]
    summary = {
        "checked": len(txns),
        "paid": len(paid),
        "paid_amount": float(sum(Decimal(t.amount) for t in paid)),
        "pending": sum(1 for t in txns if t.status == TxnStatus.pending),
        "failed": sum(1 for t in txns if t.status == TxnStatus.failed),
        "expired_now": expired,
        "issues": issues,
    }
    journal(db, None, "grandfit", "reconciled", f"Проверено {len(txns)}, расхождений {len(issues)}", {"issues": issues[:50]}, club_id=club_id)
    db.commit()
    return summary
