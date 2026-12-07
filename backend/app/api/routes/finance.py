from collections import defaultdict
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, status
from fastapi.responses import Response
from sqlalchemy import func, select

from app.api.deps import DB, AdminCtx, get_owned
from app.core.enums import PaymentKind, SubscriptionStatus
from app.models import Athlete, Club, Expense, Payment, Subscription
from app.schemas.billing import PaymentCreate, PaymentRead, SubscriptionRead
from app.services.payroll import compute_payroll
from app.services.reports import to_pdf, to_xlsx
from app.services.subscriptions import register_payment

router = APIRouter(prefix="/finance", tags=["Finance"])

METHOD_LABELS = {"cash": "Наличные", "card": "Карта", "online": "Онлайн"}


def _period(date_from: date | None, date_to: date | None) -> tuple[date, date]:
    today = date.today()
    return date_from or today.replace(day=1), date_to or today


def _dt(d: date) -> datetime:
    return datetime.combine(d, datetime.min.time())


def _payments_query(club_id: int, date_from: date, date_to: date):
    return select(Payment).where(
        Payment.club_id == club_id,
        Payment.paid_at >= _dt(date_from),
        Payment.paid_at < _dt(date_to + timedelta(days=1)),
    )


@router.get("/payments", response_model=list[PaymentRead])
def list_payments(
    ctx: AdminCtx,
    db: DB,
    date_from: date | None = None,
    date_to: date | None = None,
    athlete_id: int | None = None,
    method: str | None = None,
    limit: int = Query(500, le=5000),
):
    date_from, date_to = _period(date_from, date_to)
    stmt = _payments_query(ctx.club_id, date_from, date_to)
    if athlete_id:
        stmt = stmt.where(Payment.athlete_id == athlete_id)
    if method:
        stmt = stmt.where(Payment.method == method)
    return db.scalars(stmt.order_by(Payment.paid_at.desc()).limit(limit)).all()


@router.post("/payments", response_model=PaymentRead, status_code=201, summary="Принять оплату / оформить возврат")
def create_payment(payload: PaymentCreate, ctx: AdminCtx, db: DB):
    sub = None
    if payload.subscription_id:
        sub = get_owned(db, Subscription, payload.subscription_id, ctx.club_id, "Абонемент")
        if payload.athlete_id and payload.athlete_id != sub.athlete_id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Абонемент принадлежит другому спортсмену")
    if payload.athlete_id:
        get_owned(db, Athlete, payload.athlete_id, ctx.club_id, "Спортсмен")
    if payload.kind == PaymentKind.refund and sub and payload.amount > sub.paid_amount:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Возврат больше оплаченной суммы")
    payment = register_payment(
        db,
        club_id=ctx.club_id,
        amount=Decimal(payload.amount),
        method=payload.method,
        kind=payload.kind,
        athlete_id=payload.athlete_id,
        subscription=sub,
        note=payload.note,
        created_by=ctx.user,
        paid_at=payload.paid_at,
    )
    db.commit()
    db.refresh(payment)
    return payment


@router.get("/debts", response_model=list[SubscriptionRead], summary="Долги клиентов")
def debts(ctx: AdminCtx, db: DB):
    return db.scalars(
        select(Subscription)
        .where(
            Subscription.club_id == ctx.club_id,
            Subscription.status != SubscriptionStatus.cancelled,
            Subscription.price > Subscription.paid_amount,
        )
        .order_by(Subscription.start_date)
    ).all()


@router.get("/summary", summary="Сводка доходов и расходов")
def summary(ctx: AdminCtx, db: DB, date_from: date | None = None, date_to: date | None = None):
    date_from, date_to = _period(date_from, date_to)
    payments = db.scalars(_payments_query(ctx.club_id, date_from, date_to)).all()
    expenses = db.scalars(
        select(Expense).where(
            Expense.club_id == ctx.club_id, Expense.expense_date >= date_from, Expense.expense_date <= date_to
        )
    ).all()

    income = sum((p.amount for p in payments if p.kind == PaymentKind.income), Decimal(0))
    refunds = sum((p.amount for p in payments if p.kind == PaymentKind.refund), Decimal(0))
    spent = sum((e.amount for e in expenses), Decimal(0))
    by_method: dict[str, Decimal] = defaultdict(Decimal)
    for p in payments:
        if p.kind == PaymentKind.income:
            by_method[p.method.value] += p.amount
    by_category: dict[str, Decimal] = defaultdict(Decimal)
    for e in expenses:
        by_category[e.category] += e.amount

    total_debt = db.scalar(
        select(func.coalesce(func.sum(Subscription.price - Subscription.paid_amount), 0)).where(
            Subscription.club_id == ctx.club_id,
            Subscription.status != SubscriptionStatus.cancelled,
            Subscription.price > Subscription.paid_amount,
        )
    )
    return {
        "date_from": date_from,
        "date_to": date_to,
        "income": float(income),
        "refunds": float(refunds),
        "expenses": float(spent),
        "profit": float(income - refunds - spent),
        "debt": float(total_debt or 0),
        "payments_count": len(payments),
        "by_method": [{"method": k, "label": METHOD_LABELS.get(k, k), "amount": float(v)} for k, v in by_method.items()],
        "by_category": sorted(
            [{"category": k, "amount": float(v)} for k, v in by_category.items()], key=lambda r: -r["amount"]
        ),
    }


@router.get("/monthly", summary="Доходы/расходы по месяцам")
def monthly(ctx: AdminCtx, db: DB, months: int = Query(6, ge=1, le=24)):
    today = date.today()
    first = today.replace(day=1)
    for _ in range(months - 1):
        first = (first - timedelta(days=1)).replace(day=1)
    rows = {}
    cursor = first
    while cursor <= today:
        key = cursor.strftime("%Y-%m")
        rows[key] = {"month": key, "income": 0.0, "expenses": 0.0}
        cursor = (cursor.replace(day=28) + timedelta(days=4)).replace(day=1)

    for p in db.scalars(_payments_query(ctx.club_id, first, today)):
        sign = 1 if p.kind == PaymentKind.income else -1
        rows[p.paid_at.strftime("%Y-%m")]["income"] += sign * float(p.amount)
    for e in db.scalars(
        select(Expense).where(Expense.club_id == ctx.club_id, Expense.expense_date >= first, Expense.expense_date <= today)
    ):
        rows[e.expense_date.strftime("%Y-%m")]["expenses"] += float(e.amount)
    for r in rows.values():
        r["profit"] = round(r["income"] - r["expenses"], 2)
    return list(rows.values())


@router.get("/payroll", summary="Расчёт зарплаты тренеров")
def payroll(ctx: AdminCtx, db: DB, date_from: date | None = None, date_to: date | None = None):
    date_from, date_to = _period(date_from, date_to)
    rows = compute_payroll(db, ctx.club_id, date_from, date_to)
    return {"date_from": date_from, "date_to": date_to, "total": sum(r["amount"] for r in rows), "rows": rows}


@router.get("/export", summary="Экспорт отчёта в Excel / PDF")
def export(
    ctx: AdminCtx,
    db: DB,
    report: Literal["payments", "expenses", "payroll"] = "payments",
    fmt: Literal["xlsx", "pdf"] = "xlsx",
    date_from: date | None = None,
    date_to: date | None = None,
):
    date_from, date_to = _period(date_from, date_to)
    club = db.get(Club, ctx.club_id)
    if report == "payments":
        title = "Платежи"
        headers = ["Дата", "Спортсмен", "Тип", "Способ", "Сумма", "Комментарий"]
        rows = [
            [
                p.paid_at.strftime("%d.%m.%Y %H:%M"),
                p.athlete.full_name if p.athlete else "—",
                "Оплата" if p.kind == PaymentKind.income else "Возврат",
                METHOD_LABELS.get(p.method.value, p.method.value),
                float(p.amount) if p.kind == PaymentKind.income else -float(p.amount),
                p.note or "",
            ]
            for p in db.scalars(_payments_query(ctx.club_id, date_from, date_to).order_by(Payment.paid_at))
        ]
    elif report == "expenses":
        title = "Расходы"
        headers = ["Дата", "Категория", "Сумма", "Комментарий"]
        rows = [
            [e.expense_date.strftime("%d.%m.%Y"), e.category, float(e.amount), e.note or ""]
            for e in db.scalars(
                select(Expense)
                .where(Expense.club_id == ctx.club_id, Expense.expense_date >= date_from, Expense.expense_date <= date_to)
                .order_by(Expense.expense_date)
            )
        ]
    else:
        title = "Зарплата тренеров"
        headers = ["Тренер", "Схема", "Ставка", "Тренировок", "Посещений", "К выплате"]
        rows = [
            [r["coach_name"], r["scheme"], r["rate"], r["sessions"], r["visits"], r["amount"]]
            for r in compute_payroll(db, ctx.club_id, date_from, date_to)
        ]

    subtitle = f"{club.name} · {date_from:%d.%m.%Y} — {date_to:%d.%m.%Y}"
    filename = f"{report}_{date_from:%Y%m%d}_{date_to:%Y%m%d}.{fmt}"
    if fmt == "xlsx":
        content = to_xlsx(title, headers, rows)
        media = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    else:
        content = to_pdf(f"{title}", headers, rows, subtitle)
        media = "application/pdf"
    return Response(content, media_type=media, headers={"Content-Disposition": f'attachment; filename="{filename}"'})
