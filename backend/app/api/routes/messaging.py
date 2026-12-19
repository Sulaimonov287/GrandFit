"""
Broadcast messages (in-app + real email) and mail settings.

Audience:
    {"type": "all"}                              — everyone in the club (admins only)
    {"type": "roles", "roles": ["athlete", ...]}
    {"type": "groups", "group_ids": [1, 2]}      — athletes of the groups + their parents
    {"type": "users", "user_ids": [5, 9]}
Coaches are always restricted to their own contacts (their athletes, those athletes' parents, staff).
"""

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import EmailStr, Field
from sqlalchemy import func, select

from app.api.deps import DB, AdminCtx, Ctx, StaffCtx
from app.core.config import settings
from app.core.enums import ADMIN_ROLES, AthleteStatus, EmailStatus, Role
from app.models import Athlete, Broadcast, Club, Coach, EmailLog, Group, GroupMember, Notification, User, parent_links
from app.schemas.common import Schema
from app.services import email as mail
from app.services.chat import contact_ids
from app.services.preferences import wants_email
from app.services.realtime import publish_after_commit

router = APIRouter(tags=["Messaging"])


class Audience(Schema):
    type: Literal["all", "roles", "groups", "users"]
    roles: list[Role] = Field(default_factory=list)
    group_ids: list[int] = Field(default_factory=list)
    user_ids: list[int] = Field(default_factory=list)


class BroadcastIn(Schema):
    subject: str = Field(min_length=2, max_length=200)
    body: str = Field(min_length=1, max_length=5000)
    audience: Audience
    channels: list[Literal["in_app", "email"]] = Field(min_length=1)


class BroadcastRead(Schema):
    id: int
    subject: str
    body: str
    audience: dict
    channels: list[str]
    recipients_count: int
    emails_queued: int
    created_at: datetime
    author_name: str | None = None
    delivery: dict = {}


class TestMailIn(Schema):
    to: EmailStr


def resolve_recipients(db: DB, ctx: Ctx, audience: Audience) -> list[User]:
    base = select(User).where(User.club_id == ctx.club_id, User.is_active.is_(True), User.id != ctx.user.id)
    if audience.type == "all":
        if ctx.user.role not in (*ADMIN_ROLES, Role.super_admin):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Рассылка «всем» доступна только администрации")
        stmt = base
    elif audience.type == "roles":
        stmt = base.where(User.role.in_(audience.roles or [Role.athlete]))
    elif audience.type == "groups":
        athlete_ids = select(GroupMember.athlete_id).join(Group).where(Group.club_id == ctx.club_id, Group.id.in_(audience.group_ids))
        athlete_users = select(Athlete.user_id).where(Athlete.id.in_(athlete_ids), Athlete.user_id.is_not(None))
        parents = select(parent_links.c.parent_user_id).where(parent_links.c.athlete_id.in_(athlete_ids))
        stmt = base.where(User.id.in_(athlete_users) | User.id.in_(parents))
    else:
        stmt = base.where(User.id.in_(audience.user_ids))
    users = list(db.scalars(stmt.order_by(User.full_name)))
    if ctx.user.role == Role.coach:  # a coach can only message his own people
        allowed = contact_ids(db, ctx.user)
        users = [u for u in users if u.id in allowed]
    return users


def _without_account(db: DB, ctx: Ctx, audience: Audience, coach_groups: list[int] | None) -> int:
    """Active athletes the audience is about who have no login yet — they cannot get the message."""
    if audience.type == "users" or (audience.type == "roles" and Role.athlete not in (audience.roles or [Role.athlete])):
        return 0
    stmt = select(func.count(Athlete.id)).where(
        Athlete.club_id == ctx.club_id, Athlete.status == AthleteStatus.active, Athlete.user_id.is_(None)
    )
    group_ids = audience.group_ids if audience.type == "groups" else None
    if coach_groups is not None:  # a coach: only his own athletes count
        group_ids = coach_groups if group_ids is None else [g for g in group_ids if g in coach_groups]
    if group_ids is not None:
        stmt = stmt.where(Athlete.id.in_(select(GroupMember.athlete_id).where(GroupMember.group_id.in_(group_ids))))
    return db.scalar(stmt) or 0


@router.post("/broadcasts/preview", summary="Сколько человек получат сообщение")
def preview(audience: Audience, ctx: StaffCtx, db: DB):
    users = resolve_recipients(db, ctx, audience)
    coach_id = coach_groups = None
    if ctx.user.role == Role.coach:
        coach_id = db.scalar(select(Coach.id).where(Coach.user_id == ctx.user.id, Coach.club_id == ctx.club_id))
        coach_groups = list(db.scalars(select(Group.id).where(Group.club_id == ctx.club_id, Group.coach_id == coach_id))) if coach_id else []
    groups_total = len(coach_groups) if coach_groups is not None else db.scalar(select(func.count(Group.id)).where(Group.club_id == ctx.club_id))
    return {
        "count": len(users),
        "with_email": sum(1 for u in users if u.email),
        "sample": [u.full_name for u in users[:6]],
        # why someone is missing — the page explains it instead of showing a bare zero
        "without_account": _without_account(db, ctx, audience, coach_groups),
        "groups_total": groups_total or 0,
        "coach_profile_missing": ctx.user.role == Role.coach and coach_id is None,
    }


@router.post("/broadcasts", response_model=BroadcastRead, status_code=201, summary="Отправить сообщение пользователям")
def send_broadcast(payload: BroadcastIn, ctx: StaffCtx, db: DB):
    users = resolve_recipients(db, ctx, payload.audience)
    if not users:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Нет получателей для выбранной аудитории")
    club = db.get(Club, ctx.club_id)
    b = Broadcast(
        club_id=ctx.club_id,
        author_id=ctx.user.id,
        subject=payload.subject,
        body=payload.body,
        audience=payload.audience.model_dump(mode="json"),
        channels=list(payload.channels),
        recipients_count=len(users),
    )
    db.add(b)
    db.flush()
    for u in users:
        if "in_app" in payload.channels:
            db.add(Notification(club_id=ctx.club_id, user_id=u.id, kind="broadcast", title=payload.subject,
                                body=f"{payload.body[:400]}\n— {ctx.user.full_name}", channels=list(payload.channels)))
    if "in_app" in payload.channels:
        publish_after_commit(db, [u.id for u in users], {
            "type": "notification", "kind": "broadcast", "title": payload.subject,
            "body": f"{payload.body[:400]}\n— {ctx.user.full_name}", "url": None,
        })
    db.commit()
    if "email" in payload.channels:
        for u in users:
            if wants_email(u, "broadcast"):  # confirmed address, «Клуб» emails kept on
                mail.queue(
                    u.email,
                    payload.subject,
                    payload.subject,
                    f"{payload.body}\n\n— {ctx.user.full_name}, {club.name}",
                    club_id=ctx.club_id,
                    broadcast_id=b.id,
                    kind="broadcast",
                    club_name=club.name,
                    cta_label="Открыть GrandFit",
                    cta_path="/",
                )
                b.emails_queued += 1
        db.commit()
    db.refresh(b)
    return _read(db, b)


def _read(db: DB, b: Broadcast) -> BroadcastRead:
    stats = {s: 0 for s in EmailStatus}
    for st in db.scalars(select(EmailLog.status).where(EmailLog.broadcast_id == b.id)):
        stats[st] += 1
    return BroadcastRead.model_validate(b).model_copy(
        update={"author_name": b.author.full_name if b.author else None, "delivery": {k.value: v for k, v in stats.items()}}
    )


@router.get("/broadcasts", response_model=list[BroadcastRead])
def list_broadcasts(ctx: StaffCtx, db: DB, limit: int = Query(30, le=200)):
    stmt = select(Broadcast).where(Broadcast.club_id == ctx.club_id)
    if ctx.user.role == Role.coach:
        stmt = stmt.where(Broadcast.author_id == ctx.user.id)
    return [_read(db, b) for b in db.scalars(stmt.order_by(Broadcast.created_at.desc()).limit(limit))]


# ---------------------------------------------------------------- mail settings
@router.get("/mail/status", summary="Настроена ли отправка писем")
def mail_status(ctx: AdminCtx):
    return {
        "configured": mail.is_configured(),
        "host": settings.SMTP_HOST or None,
        "port": settings.SMTP_PORT,
        "from_email": mail.sender_email() if mail.is_configured() else None,
        "from_name": settings.SMTP_FROM_NAME,
        "events_enabled": mail.events_enabled(),
        "outbox": str(mail.outbox_dir()) if not mail.is_configured() else None,
    }


@router.post("/mail/test", summary="Отправить тестовое письмо (синхронно, с реальным результатом)")
def mail_test(payload: TestMailIn, ctx: AdminCtx, db: DB):
    club = db.get(Club, ctx.club_id)
    st, error = mail.send_now(
        payload.to,
        "Тестовое письмо GrandFit",
        "Почта настроена ✓",
        f"Это тестовое письмо из клуба «{club.name}». Если вы его видите — уведомления и рассылки будут приходить на email.",
        club_id=ctx.club_id,
        kind="test",
        club_name=club.name,
        cta_label="Открыть GrandFit",
        cta_path="/",
    )
    return {"status": st, "error": error, "configured": mail.is_configured()}


@router.get("/mail/logs", summary="Журнал доставки писем")
def mail_logs(ctx: AdminCtx, db: DB, limit: int = Query(50, le=500)):
    rows = db.scalars(select(EmailLog).where(EmailLog.club_id == ctx.club_id).order_by(EmailLog.created_at.desc()).limit(limit))
    return [
        {"id": r.id, "to": r.to_email, "subject": r.subject, "kind": r.kind, "status": r.status, "error": r.error, "created_at": r.created_at}
        for r in rows
    ]
