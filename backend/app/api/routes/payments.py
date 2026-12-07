"""Online payments API: shop in the cabinet, checkout, provider webhooks, payment page, admin journal."""

import html
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Header, HTTPException, Query, Request, Response, status
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import Field
from sqlalchemy import select

from app.api.access import athlete_ids_for_user, resolve_athlete
from app.api.deps import DB, AdminCtx, MemberCtx, get_owned
from app.core.config import settings
from app.core.enums import SubscriptionStatus, TxnPurpose, TxnStatus
from app.models import Club, OnlineTransaction, Order, PaymentEvent, Subscription, Tariff
from app.models.base import now_local
from app.schemas.billing import SubscriptionRead, TariffRead
from app.schemas.common import Money, Schema
from app.services import reports
from app.services.payments import service as svc
from app.services.payments.providers import ProviderError, enabled_providers, get_provider

router = APIRouter(prefix="/payments", tags=["Online payments"])

TEST_CARDS = [
    {"number": "9762 0000 0005 1234", "brand": "Корти Милли", "result": "Успешная оплата"},
    {"number": "9860 0000 0004 4321", "brand": "Humo", "result": "Успешная оплата"},
    {"number": "4111 1111 1111 1111", "brand": "Visa", "result": "Успешная оплата"},
    {"number": "5555 0000 0004 4444", "brand": "Mastercard", "result": "Успешная оплата"},
    {"number": "9762 0000 0007 0002", "brand": "Корти Милли", "result": "Отказ: недостаточно средств"},
    {"number": "4000 0000 0000 0010", "brand": "Visa", "result": "Отказ: карта заблокирована"},
]


class TxnRead(Schema):
    id: int
    purpose: TxnPurpose
    description: str
    provider: str
    provider_name: str = ""
    pay_method: str = "card"
    amount: Money
    currency: str
    status: TxnStatus
    athlete_id: int | None = None
    subscription_id: int | None = None
    order_id: int | None = None
    payment_id: int | None = None
    promo_code: str | None = None
    discount_percent: int = 0
    card_mask: str | None = None
    card_brand: str | None = None
    provider_txn_id: str | None = None
    error: str | None = None
    created_at: datetime
    paid_at: datetime | None = None
    checkout_url: str | None = None


class EventRead(Schema):
    id: int
    transaction_id: int | None = None
    provider: str
    kind: str
    event_id: str | None = None
    message: str | None = None
    created_at: datetime


class CheckoutIn(Schema):
    purpose: TxnPurpose = TxnPurpose.subscription
    provider: str
    athlete_id: int | None = None
    tariff_id: int | None = None
    subscription_id: int | None = None
    amount: Money | None = Field(default=None, gt=0)  # partial payment of a debt
    promo_code: str | None = Field(default=None, max_length=40)
    pay_method: Literal["card", "phone"] = "card"
    phone: str | None = Field(default=None, max_length=20)


class PhoneStartIn(Schema):
    phone: str = Field(min_length=9, max_length=20)


class PhoneConfirmIn(Schema):
    code: str = Field(min_length=4, max_length=6)


class QuoteIn(Schema):
    tariff_id: int
    promo_code: str | None = Field(default=None, max_length=40)


class CardIn(Schema):
    card_number: str = Field(min_length=12, max_length=30)
    exp: str = Field(max_length=5)
    cvc: str = Field(max_length=4)


def _read(txn: OnlineTransaction, with_url: bool = False) -> TxnRead:
    out = TxnRead.model_validate(txn)
    out.provider_name = get_provider(txn.provider).info.name
    if with_url:
        out.checkout_url = svc.checkout_url(txn)
    return out


def _visible_txn(db: DB, ctx, txn_id: int) -> OnlineTransaction:
    txn = get_owned(db, OnlineTransaction, txn_id, ctx.club_id, "Платёж")
    if ctx.is_admin:
        return txn
    allowed = athlete_ids_for_user(db, ctx) or []
    if txn.user_id != ctx.user.id and txn.athlete_id not in allowed:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Платёж не найден")
    return txn


# ---------------------------------------------------------------- public
@router.get("/providers", summary="Доступные способы онлайн-оплаты")
def providers():
    return {"sandbox": settings.PAYMENTS_SANDBOX, "providers": enabled_providers(), "test_cards": TEST_CARDS if settings.PAYMENTS_SANDBOX else []}


# ---------------------------------------------------------------- cabinet: shop
@router.get("/shop", summary="Что можно оплатить онлайн: тарифы клуба и долги")
def shop(ctx: MemberCtx, db: DB, athlete_id: int | None = None):
    athlete = resolve_athlete(db, ctx, athlete_id)
    club = db.get(Club, ctx.club_id)
    tariffs = db.scalars(select(Tariff).where(Tariff.club_id == ctx.club_id, Tariff.is_active.is_(True)).order_by(Tariff.price)).all()
    debts = [
        s for s in db.scalars(
            select(Subscription).where(
                Subscription.athlete_id == athlete.id,
                Subscription.status != SubscriptionStatus.cancelled,
                Subscription.price > Subscription.paid_amount,
            )
        )
    ]
    return {
        "online_enabled": svc.club_accepts_online(db, ctx.club_id),
        "currency": club.currency,
        "athlete": {"id": athlete.id, "full_name": athlete.full_name},
        "providers": enabled_providers(),
        "sandbox": settings.PAYMENTS_SANDBOX,
        "tariffs": [TariffRead.model_validate(t) for t in tariffs],
        "debts": [SubscriptionRead.model_validate(s) for s in debts],
    }


@router.post("/quote", summary="Цена с учётом промокода")
def quote(payload: QuoteIn, ctx: MemberCtx, db: DB):
    tariff = get_owned(db, Tariff, payload.tariff_id, ctx.club_id, "Тариф")
    amount, discount, code = svc.quote_subscription(db, ctx.club_id, tariff, payload.promo_code)
    return {"price": float(tariff.price), "amount": float(amount), "discount_percent": discount, "promo_code": code}


@router.post("/checkout", response_model=TxnRead, status_code=201, summary="Начать онлайн-оплату (Idempotency-Key обязателен для повторов)")
def checkout(payload: CheckoutIn, ctx: MemberCtx, db: DB, idempotency_key: Annotated[str | None, Header()] = None):
    athlete = resolve_athlete(db, ctx, payload.athlete_id)
    tariff = sub = None
    if payload.purpose == TxnPurpose.subscription:
        if payload.tariff_id is None:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Выберите тариф")
        tariff = get_owned(db, Tariff, payload.tariff_id, ctx.club_id, "Тариф")
    else:
        sub = get_owned(db, Subscription, payload.subscription_id, ctx.club_id, "Абонемент")
    txn = svc.start_checkout(
        db, club_id=ctx.club_id, user=ctx.user, athlete=athlete, provider_code=payload.provider, purpose=payload.purpose,
        idempotency_key=idempotency_key, tariff=tariff, subscription=sub, amount=payload.amount, promo_code=payload.promo_code,
        pay_method=payload.pay_method, phone=payload.phone,
    )
    db.commit()
    return _read(txn, with_url=True)


@router.get("/my", response_model=list[TxnRead], summary="История моих онлайн-оплат")
def my_transactions(ctx: MemberCtx, db: DB, athlete_id: int | None = None):
    allowed = athlete_ids_for_user(db, ctx) or []
    stmt = select(OnlineTransaction).where(
        OnlineTransaction.club_id == ctx.club_id,
        (OnlineTransaction.user_id == ctx.user.id) | OnlineTransaction.athlete_id.in_(allowed),
    )
    if athlete_id:
        stmt = stmt.where(OnlineTransaction.athlete_id == athlete_id)
    return [_read(t, with_url=True) for t in db.scalars(stmt.order_by(OnlineTransaction.id.desc()).limit(100))]


@router.get("/transactions/{txn_id}", response_model=TxnRead)
def get_transaction(txn_id: int, ctx: MemberCtx, db: DB):
    return _read(_visible_txn(db, ctx, txn_id), with_url=True)


def _buyer(db: DB, txn: OnlineTransaction) -> str | None:
    order = db.get(Order, txn.order_id) if txn.order_id else None
    return f"{order.buyer_name}, {order.phone}" if order else None


@router.get("/transactions/{txn_id}/receipt", summary="Электронный чек (PDF)")
def receipt(txn_id: int, ctx: MemberCtx, db: DB):
    txn = _visible_txn(db, ctx, txn_id)
    if txn.status != TxnStatus.paid:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Чек доступен только для оплаченных платежей")
    club = db.get(Club, txn.club_id)
    rows = [
        ["Клуб", club.name],
        ["Назначение", txn.description],
        ["Спортсмен / покупатель", txn.athlete.full_name if txn.athlete else (_buyer(db, txn) or "—")],
        ["Сумма", f"{txn.amount} {txn.currency}"],
        ["Скидка", f"{txn.discount_percent}% ({txn.promo_code})" if txn.discount_percent else "—"],
        ["Способ оплаты", f"{get_provider(txn.provider).info.name} · {txn.card_brand or ''} {txn.card_mask or ''}".strip()],
        ["Дата и время", f"{txn.paid_at:%d.%m.%Y %H:%M}"],
        ["№ операции GrandFit", f"GF-{txn.id:06d}"],
        ["№ операции банка", txn.provider_txn_id or "—"],
    ]
    pdf = reports.to_pdf(f"Электронный чек GF-{txn.id:06d}", ["Поле", "Значение"], rows, f"{club.name} · {club.email or ''} {club.phone or ''}")
    return Response(pdf, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="receipt_GF-{txn.id:06d}.pdf"'})


# ---------------------------------------------------------------- provider callbacks
@router.post("/webhook/{provider}", summary="Callback платёжного провайдера (подпись HMAC-SHA256 в X-Signature)")
async def webhook(provider: str, request: Request, db: DB):
    body = await request.body()
    headers = {k.lower(): v for k, v in request.headers.items()}
    code, data = svc.handle_webhook(db, provider, body, headers)
    return JSONResponse(data, status_code=code)


@router.get("/redirect/{token}", response_class=HTMLResponse, include_in_schema=False)
def redirect_to_bank(token: str, db: DB):
    """Live providers with a form-POST checkout (Alif WebCheckout): the payer's browser posts the signed form to the bank."""
    txn = _by_token(db, token)
    if txn.status != TxnStatus.pending:
        return HTMLResponse(f'<meta http-equiv="refresh" content="0;url={html.escape(svc.return_url(txn))}">')
    try:
        action, fields = get_provider(txn.provider).adapter.checkout_form(txn)
    except ProviderError as exc:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, str(exc)) from exc
    inputs = "".join(f'<input type="hidden" name="{html.escape(k)}" value="{html.escape(str(v))}">' for k, v in fields.items())
    return HTMLResponse(
        f"""<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Переход к оплате</title></head>
<body style="font-family:system-ui;display:flex;align-items:center;justify-content:center;height:100vh;color:#334155">
<form id="pay" method="post" action="{html.escape(action)}">{inputs}<p>Переход на защищённую страницу банка…</p>
<noscript><button type="submit">Перейти к оплате</button></noscript></form>
<script>document.getElementById('pay').submit()</script></body></html>"""
    )


# ---------------------------------------------------------------- hosted payment page (sandbox = GrandFit acts as the bank)
def _by_token(db: DB, token: str) -> OnlineTransaction:
    txn = db.scalar(select(OnlineTransaction).where(OnlineTransaction.checkout_token == token))
    if txn is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Платёж не найден")
    return txn



@router.get("/checkout/{token}", summary="Данные для платёжной страницы")
def checkout_page(token: str, db: DB):
    txn = _by_token(db, token)
    if txn.status == TxnStatus.pending and txn.expires_at < now_local():
        svc.sandbox_cancel(db, txn)
    club = db.get(Club, txn.club_id)
    provider = get_provider(txn.provider)
    return {
        "id": txn.id,
        "club": club.name,
        "description": txn.description,
        "return_url": svc.return_url(txn),
        "pay_method": txn.pay_method,
        "payer_phone": txn.payer_phone,
        "amount": float(txn.amount),
        "currency": txn.currency,
        "status": txn.status,
        "error": txn.error,
        "card_mask": txn.card_mask,
        "expires_at": txn.expires_at,
        "provider": provider.public(),
        "test_cards": [c for c in TEST_CARDS if svc.detect_brand(c["number"]) in provider.info.cards] if provider.mode == "sandbox" else [],
    }


@router.post("/checkout/{token}/pay", summary="Оплатить картой (тестовая страница банка)")
def checkout_pay(token: str, payload: CardIn, db: DB):
    txn = _by_token(db, token)
    code, data = svc.sandbox_pay(db, txn, pan=payload.card_number, exp=payload.exp, cvc=payload.cvc)
    db.refresh(txn)
    if code != 200:
        raise HTTPException(code, data.get("detail", "Ошибка оплаты"))
    return {"status": txn.status, "error": txn.error, "card_mask": txn.card_mask, "transaction_id": txn.id}


@router.post("/checkout/{token}/phone", summary="Оплата по номеру телефона: отправить код подтверждения")
def checkout_phone_start(token: str, payload: PhoneStartIn, db: DB):
    data = svc.sandbox_phone_start(db, _by_token(db, token), payload.phone)
    if not settings.PAYMENTS_SANDBOX:
        data.pop("test_code", None)
    return data


@router.post("/checkout/{token}/phone/confirm", summary="Оплата по номеру телефона: подтвердить кодом")
def checkout_phone_confirm(token: str, payload: PhoneConfirmIn, db: DB):
    txn = _by_token(db, token)
    code, data = svc.sandbox_phone_confirm(db, txn, payload.code)
    db.refresh(txn)
    if code != 200:
        raise HTTPException(code, data.get("detail", "Ошибка оплаты"))
    return {"status": txn.status, "error": txn.error, "card_mask": txn.card_mask, "transaction_id": txn.id}


@router.post("/checkout/{token}/cancel", status_code=204)
def checkout_cancel(token: str, db: DB):
    svc.sandbox_cancel(db, _by_token(db, token))


# ---------------------------------------------------------------- club admin
@router.get("/admin/transactions", response_model=list[TxnRead], summary="Онлайн-транзакции клуба")
def admin_transactions(ctx: AdminCtx, db: DB, status_: TxnStatus | None = Query(None, alias="status"), provider: str | None = None, limit: int = Query(200, le=1000)):
    stmt = select(OnlineTransaction).where(OnlineTransaction.club_id == ctx.club_id)
    if status_:
        stmt = stmt.where(OnlineTransaction.status == status_)
    if provider:
        stmt = stmt.where(OnlineTransaction.provider == provider)
    return [_read(t) for t in db.scalars(stmt.order_by(OnlineTransaction.id.desc()).limit(limit))]


@router.get("/admin/events", response_model=list[EventRead], summary="Журнал платёжных операций")
def admin_events(ctx: AdminCtx, db: DB, transaction_id: int | None = None, limit: int = Query(200, le=1000)):
    stmt = select(PaymentEvent).where(PaymentEvent.club_id == ctx.club_id)
    if transaction_id:
        stmt = stmt.where(PaymentEvent.transaction_id == transaction_id)
    return db.scalars(stmt.order_by(PaymentEvent.id.desc()).limit(limit)).all()


@router.get("/admin/summary", summary="Итоги онлайн-оплат")
def admin_summary(ctx: AdminCtx, db: DB):
    txns = db.scalars(select(OnlineTransaction).where(OnlineTransaction.club_id == ctx.club_id)).all()
    by_provider: dict[str, dict] = {}
    for t in txns:
        row = by_provider.setdefault(t.provider, {"provider": t.provider, "name": get_provider(t.provider).info.name, "paid": 0, "amount": 0.0, "failed": 0})
        if t.status == TxnStatus.paid:
            row["paid"] += 1
            row["amount"] += float(t.amount)
        elif t.status == TxnStatus.failed:
            row["failed"] += 1
    paid = [t for t in txns if t.status == TxnStatus.paid]
    return {
        "total": len(txns),
        "paid": len(paid),
        "paid_amount": float(sum(Decimal(t.amount) for t in paid)),
        "pending": sum(1 for t in txns if t.status == TxnStatus.pending),
        "failed": sum(1 for t in txns if t.status == TxnStatus.failed),
        "conversion": round(len(paid) / len(txns) * 100, 1) if txns else None,
        "by_provider": list(by_provider.values()),
    }


@router.post("/admin/reconcile", summary="Сверка платежей с провайдерами и кассой")
def admin_reconcile(ctx: AdminCtx, db: DB):
    return svc.reconcile(db, ctx.club_id)
