from datetime import date, timedelta

from fastapi import APIRouter, Query
from sqlalchemy import select

from app.api.deps import DB, StaffCtx, get_owned
from app.core.enums import SubscriptionStatus
from app.models import Athlete, Subscription, Tariff
from app.schemas.billing import CancelIn, ExtendIn, FreezeIn, SubscriptionCreate, SubscriptionRead
from app.services import subscriptions as svc

router = APIRouter(prefix="/subscriptions", tags=["Subscriptions"])


@router.get("", response_model=list[SubscriptionRead])
def list_subscriptions(
    ctx: StaffCtx,
    db: DB,
    status: SubscriptionStatus | None = None,
    athlete_id: int | None = None,
    tariff_id: int | None = None,
    expiring_in_days: int | None = Query(None, ge=0, le=90, description="Заканчиваются в ближайшие N дней"),
    with_debt: bool = False,
    limit: int = Query(500, le=2000),
):
    svc.refresh_statuses(db, ctx.club_id)
    db.commit()
    stmt = select(Subscription).where(Subscription.club_id == ctx.club_id)
    if status:
        stmt = stmt.where(Subscription.status == status)
    if athlete_id:
        stmt = stmt.where(Subscription.athlete_id == athlete_id)
    if tariff_id:
        stmt = stmt.where(Subscription.tariff_id == tariff_id)
    if expiring_in_days is not None:
        stmt = stmt.where(
            Subscription.status == SubscriptionStatus.active,
            Subscription.end_date <= date.today() + timedelta(days=expiring_in_days),
        )
    if with_debt:
        stmt = stmt.where(
            Subscription.price > Subscription.paid_amount, Subscription.status != SubscriptionStatus.cancelled
        )
    return db.scalars(stmt.order_by(Subscription.created_at.desc()).limit(limit)).all()


@router.post("", response_model=SubscriptionRead, status_code=201, summary="Продать абонемент")
def sell_subscription(payload: SubscriptionCreate, ctx: StaffCtx, db: DB):
    athlete = get_owned(db, Athlete, payload.athlete_id, ctx.club_id, "Спортсмен")
    tariff = get_owned(db, Tariff, payload.tariff_id, ctx.club_id, "Тариф")
    sub = svc.create_subscription(
        db,
        club_id=ctx.club_id,
        athlete=athlete,
        tariff=tariff,
        start_date=payload.start_date,
        promo_code=payload.promo_code,
        discount_percent=payload.discount_percent,
        auto_renew=payload.auto_renew,
        pay_amount=payload.pay_amount,
        pay_method=payload.pay_method,
        created_by=ctx.user,
    )
    db.commit()
    db.refresh(sub)
    return sub


@router.get("/{sub_id}", response_model=SubscriptionRead)
def get_subscription(sub_id: int, ctx: StaffCtx, db: DB):
    return get_owned(db, Subscription, sub_id, ctx.club_id, "Абонемент")


@router.post("/{sub_id}/freeze", response_model=SubscriptionRead)
def freeze(sub_id: int, payload: FreezeIn, ctx: StaffCtx, db: DB):
    sub = svc.freeze(get_owned(db, Subscription, sub_id, ctx.club_id, "Абонемент"), payload.days)
    db.commit()
    return sub


@router.post("/{sub_id}/unfreeze", response_model=SubscriptionRead)
def unfreeze(sub_id: int, ctx: StaffCtx, db: DB):
    sub = svc.unfreeze(get_owned(db, Subscription, sub_id, ctx.club_id, "Абонемент"))
    db.commit()
    return sub


@router.post("/{sub_id}/extend", response_model=SubscriptionRead)
def extend(sub_id: int, payload: ExtendIn, ctx: StaffCtx, db: DB):
    sub = svc.extend(get_owned(db, Subscription, sub_id, ctx.club_id, "Абонемент"), payload.days, payload.visits)
    db.commit()
    return sub


@router.post("/{sub_id}/cancel", response_model=SubscriptionRead)
def cancel(sub_id: int, payload: CancelIn, ctx: StaffCtx, db: DB):
    sub = get_owned(db, Subscription, sub_id, ctx.club_id, "Абонемент")
    svc.cancel(db, sub, payload.refund_amount, payload.refund_method, payload.reason, ctx.user)
    db.commit()
    return sub


@router.post("/{sub_id}/renew", response_model=SubscriptionRead, status_code=201, summary="Продлить тем же тарифом")
def renew(sub_id: int, ctx: StaffCtx, db: DB):
    old = get_owned(db, Subscription, sub_id, ctx.club_id, "Абонемент")
    start = max(old.end_date + timedelta(days=1), date.today())
    new = svc.create_subscription(
        db,
        club_id=ctx.club_id,
        athlete=old.athlete,
        tariff=old.tariff,
        start_date=start,
        discount_percent=old.discount_percent,
        auto_renew=old.auto_renew,
        created_by=ctx.user,
    )
    old.auto_renew = False
    db.commit()
    db.refresh(new)
    return new


@router.patch("/{sub_id}/auto-renew", response_model=SubscriptionRead)
def toggle_auto_renew(sub_id: int, enabled: bool, ctx: StaffCtx, db: DB):
    sub = get_owned(db, Subscription, sub_id, ctx.club_id, "Абонемент")
    sub.auto_renew = enabled
    db.commit()
    return sub
