import io
from collections import defaultdict

import qrcode
from fastapi import APIRouter, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, or_, select

from app.api.access import get_visible_athlete
from app.api.deps import DB, AdminCtx, MemberCtx, StaffCtx, get_owned
from app.core.enums import AthleteStatus, Role, SubscriptionStatus
from app.core.security import generate_qr_token, hash_password
from app.models import (
    Athlete,
    AthleteEvent,
    Attendance,
    Branch,
    Coach,
    Group,
    GroupMember,
    Payment,
    Subscription,
    User,
)
from app.schemas.billing import PaymentRead, SubscriptionRead
from app.schemas.people import (
    AccountIn,
    AthleteCreate,
    AthleteEventCreate,
    AthleteEventRead,
    AthleteListItem,
    AthleteRead,
    AthleteUpdate,
    ParentBrief,
    ParentCreate,
)
from app.schemas.training import AttendanceRead, GroupRead
from app.services.schedule import notify_group_join

router = APIRouter(prefix="/athletes", tags=["Athletes"])


@router.get("", response_model=list[AthleteListItem])
def list_athletes(
    ctx: StaffCtx,
    db: DB,
    q: str | None = None,
    status_: AthleteStatus | None = Query(AthleteStatus.active, alias="status"),
    branch_id: int | None = None,
    group_id: int | None = None,
    has_debt: bool | None = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(500, ge=1, le=2000),
):
    stmt = select(Athlete).where(Athlete.club_id == ctx.club_id)
    if ctx.role == Role.coach:  # a coach works with the athletes of his own groups
        coach_id = db.scalar(select(Coach.id).where(Coach.user_id == ctx.user.id))
        stmt = stmt.where(Athlete.id.in_(select(GroupMember.athlete_id).join(Group).where(Group.coach_id == coach_id)))
    if status_:
        stmt = stmt.where(Athlete.status == status_)
    if q:
        stmt = stmt.where(or_(Athlete.full_name.ilike(f"%{q}%"), Athlete.phone.ilike(f"%{q}%")))
    if branch_id:
        stmt = stmt.where(Athlete.branch_id == branch_id)
    if group_id:
        stmt = stmt.where(Athlete.id.in_(select(GroupMember.athlete_id).where(GroupMember.group_id == group_id)))
    athletes = db.scalars(stmt.order_by(Athlete.full_name).offset(skip).limit(limit)).all()
    ids = [a.id for a in athletes]
    if not ids:
        return []

    # Batch-load computed data (avoid N+1 queries)
    active_subs: dict[int, Subscription] = {}
    for sub in db.scalars(
        select(Subscription)
        .where(Subscription.athlete_id.in_(ids), Subscription.status.in_([SubscriptionStatus.active, SubscriptionStatus.frozen]))
        .order_by(Subscription.end_date.desc())
    ):
        active_subs.setdefault(sub.athlete_id, sub)

    debts = dict(
        db.execute(
            select(Subscription.athlete_id, func.sum(Subscription.price - Subscription.paid_amount))
            .where(
                Subscription.athlete_id.in_(ids),
                Subscription.status != SubscriptionStatus.cancelled,
                Subscription.price > Subscription.paid_amount,
            )
            .group_by(Subscription.athlete_id)
        ).all()
    )
    groups: dict[int, list[str]] = defaultdict(list)
    for athlete_id, name in db.execute(
        select(GroupMember.athlete_id, Group.name).join(Group).where(GroupMember.athlete_id.in_(ids))
    ):
        groups[athlete_id].append(name)

    result = []
    for a in athletes:
        sub = active_subs.get(a.id)
        item = AthleteListItem.model_validate(a).model_copy(
            update={
                "active_subscription": sub.tariff.name if sub else None,
                "visits_left": sub.visits_left if sub else None,
                "subscription_end": sub.end_date if sub else None,
                "debt": float(debts.get(a.id) or 0),
                "groups": groups.get(a.id, []),
            }
        )
        if has_debt is None or (item.debt > 0) == has_debt:
            result.append(item)
    return result


@router.post("", response_model=AthleteRead, status_code=201)
def create_athlete(payload: AthleteCreate, ctx: StaffCtx, db: DB):
    data = payload.model_dump(exclude={"account", "group_ids"})
    if data.get("branch_id"):
        get_owned(db, Branch, data["branch_id"], ctx.club_id, "Филиал")
    athlete = Athlete(**data, club_id=ctx.club_id)
    if payload.account:
        email = payload.account.email.lower()
        if db.scalar(select(User.id).where(User.email == email)):
            raise HTTPException(status.HTTP_409_CONFLICT, "Email уже используется")
        user = User(
            club_id=ctx.club_id,
            email=email,
            hashed_password=hash_password(payload.account.password),
            full_name=payload.full_name,
            phone=payload.phone,
            role=Role.athlete,
        )
        db.add(user)
        db.flush()
        athlete.user_id = user.id
        athlete.email = athlete.email or email
    db.add(athlete)
    db.flush()
    for gid in payload.group_ids:
        group = get_owned(db, Group, gid, ctx.club_id, "Группа")
        if len(group.members) >= group.capacity:
            raise HTTPException(status.HTTP_409_CONFLICT, f"Группа «{group.name}» заполнена")
        db.add(GroupMember(group_id=group.id, athlete_id=athlete.id))
        notify_group_join(db, group, athlete)
    db.commit()
    db.refresh(athlete)
    return athlete


@router.get("/{athlete_id}", response_model=AthleteRead)
def get_athlete(athlete_id: int, ctx: MemberCtx, db: DB):
    return get_visible_athlete(db, ctx, athlete_id)


@router.patch("/{athlete_id}", response_model=AthleteRead)
def update_athlete(athlete_id: int, payload: AthleteUpdate, ctx: StaffCtx, db: DB):
    athlete = get_owned(db, Athlete, athlete_id, ctx.club_id, "Спортсмен")
    data = payload.model_dump(exclude_unset=True)
    if data.get("branch_id"):
        get_owned(db, Branch, data["branch_id"], ctx.club_id, "Филиал")
    for key, value in data.items():
        setattr(athlete, key, value)
    db.commit()
    db.refresh(athlete)
    return athlete


@router.post("/{athlete_id}/archive", response_model=AthleteRead)
def archive_athlete(athlete_id: int, ctx: StaffCtx, db: DB):
    athlete = get_owned(db, Athlete, athlete_id, ctx.club_id, "Спортсмен")
    athlete.status = AthleteStatus.archived
    db.commit()
    return athlete


@router.post("/{athlete_id}/restore", response_model=AthleteRead)
def restore_athlete(athlete_id: int, ctx: StaffCtx, db: DB):
    athlete = get_owned(db, Athlete, athlete_id, ctx.club_id, "Спортсмен")
    athlete.status = AthleteStatus.active
    db.commit()
    return athlete


@router.delete("/{athlete_id}", status_code=204)
def delete_athlete(athlete_id: int, ctx: AdminCtx, db: DB):
    athlete = get_owned(db, Athlete, athlete_id, ctx.club_id, "Спортсмен")
    if db.scalar(select(func.count(Payment.id)).where(Payment.athlete_id == athlete.id)):
        raise HTTPException(status.HTTP_409_CONFLICT, "У спортсмена есть платежи — используйте архивацию")
    db.delete(athlete)
    db.commit()


# ---------------------------------------------------------------- QR code
@router.get("/{athlete_id}/qr", summary="QR-код спортсмена (PNG)")
def athlete_qr(athlete_id: int, ctx: MemberCtx, db: DB):
    athlete = get_visible_athlete(db, ctx, athlete_id)
    img = qrcode.make(f"GF:{athlete.qr_token}", box_size=10, border=2)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return StreamingResponse(buf, media_type="image/png")


@router.post("/{athlete_id}/regenerate-qr", response_model=AthleteRead)
def regenerate_qr(athlete_id: int, ctx: StaffCtx, db: DB):
    athlete = get_owned(db, Athlete, athlete_id, ctx.club_id, "Спортсмен")
    athlete.qr_token = generate_qr_token()
    db.commit()
    return athlete


@router.post("/{athlete_id}/account", response_model=AthleteRead, summary="Создать личный кабинет существующему спортсмену")
def create_account(athlete_id: int, payload: AccountIn, ctx: StaffCtx, db: DB):
    athlete = get_owned(db, Athlete, athlete_id, ctx.club_id, "Спортсмен")
    if athlete.user_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "У спортсмена уже есть кабинет")
    email = payload.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email уже используется")
    user = User(
        club_id=ctx.club_id,
        email=email,
        hashed_password=hash_password(payload.password),
        full_name=athlete.full_name,
        phone=athlete.phone,
        role=Role.athlete,
    )
    db.add(user)
    db.flush()
    athlete.user_id = user.id
    athlete.email = athlete.email or email
    db.commit()
    db.refresh(athlete)
    return athlete


# ---------------------------------------------------------------- parents
@router.post("/{athlete_id}/parents", response_model=ParentBrief, status_code=201)
def add_parent(athlete_id: int, payload: ParentCreate, ctx: StaffCtx, db: DB):
    athlete = get_owned(db, Athlete, athlete_id, ctx.club_id, "Спортсмен")
    email = payload.email.lower()
    parent = db.scalar(select(User).where(User.email == email))
    if parent is None:
        if not payload.password:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Для нового родителя укажите пароль")
        parent = User(
            club_id=ctx.club_id,
            email=email,
            hashed_password=hash_password(payload.password),
            full_name=payload.full_name,
            phone=payload.phone,
            role=Role.parent,
        )
        db.add(parent)
        db.flush()
    elif parent.club_id != ctx.club_id or parent.role != Role.parent:
        raise HTTPException(status.HTTP_409_CONFLICT, "Этот email занят пользователем с другой ролью")
    if parent not in athlete.parents:
        athlete.parents.append(parent)
    db.commit()
    return parent


@router.delete("/{athlete_id}/parents/{user_id}", status_code=204)
def remove_parent(athlete_id: int, user_id: int, ctx: StaffCtx, db: DB):
    athlete = get_owned(db, Athlete, athlete_id, ctx.club_id, "Спортсмен")
    athlete.parents = [p for p in athlete.parents if p.id != user_id]
    db.commit()


# ---------------------------------------------------------------- history
@router.get("/{athlete_id}/events", response_model=list[AthleteEventRead])
def list_events(athlete_id: int, ctx: MemberCtx, db: DB):
    get_visible_athlete(db, ctx, athlete_id)
    return db.scalars(
        select(AthleteEvent).where(AthleteEvent.athlete_id == athlete_id).order_by(AthleteEvent.event_date.desc())
    ).all()


@router.post("/{athlete_id}/events", response_model=AthleteEventRead, status_code=201)
def add_event(athlete_id: int, payload: AthleteEventCreate, ctx: StaffCtx, db: DB):
    get_owned(db, Athlete, athlete_id, ctx.club_id, "Спортсмен")
    event = AthleteEvent(**payload.model_dump(), athlete_id=athlete_id, club_id=ctx.club_id)
    db.add(event)
    db.commit()
    db.refresh(event)
    return event


@router.delete("/{athlete_id}/events/{event_id}", status_code=204)
def delete_event(athlete_id: int, event_id: int, ctx: StaffCtx, db: DB):
    event = get_owned(db, AthleteEvent, event_id, ctx.club_id, "Событие")
    if event.athlete_id != athlete_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Событие не найдено")
    db.delete(event)
    db.commit()


@router.get("/{athlete_id}/subscriptions", response_model=list[SubscriptionRead])
def athlete_subscriptions(athlete_id: int, ctx: MemberCtx, db: DB):
    get_visible_athlete(db, ctx, athlete_id)
    return db.scalars(
        select(Subscription).where(Subscription.athlete_id == athlete_id).order_by(Subscription.start_date.desc())
    ).all()


@router.get("/{athlete_id}/attendance", response_model=list[AttendanceRead])
def athlete_attendance(athlete_id: int, ctx: MemberCtx, db: DB, limit: int = Query(100, le=500)):
    get_visible_athlete(db, ctx, athlete_id)
    return db.scalars(
        select(Attendance)
        .where(Attendance.athlete_id == athlete_id)
        .order_by(Attendance.checked_at.desc())
        .limit(limit)
    ).all()


@router.get("/{athlete_id}/payments", response_model=list[PaymentRead])
def athlete_payments(athlete_id: int, ctx: MemberCtx, db: DB):
    get_visible_athlete(db, ctx, athlete_id)
    return db.scalars(select(Payment).where(Payment.athlete_id == athlete_id).order_by(Payment.paid_at.desc())).all()


@router.get("/{athlete_id}/groups", response_model=list[GroupRead])
def athlete_groups(athlete_id: int, ctx: MemberCtx, db: DB):
    get_visible_athlete(db, ctx, athlete_id)
    groups = db.scalars(
        select(Group).join(GroupMember).where(GroupMember.athlete_id == athlete_id, Group.club_id == ctx.club_id)
    ).all()
    return [GroupRead.model_validate(g).model_copy(update={"members_count": len(g.members)}) for g in groups]
