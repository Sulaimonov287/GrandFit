"""
Chat: REST for history + WebSocket for realtime delivery.

Two kinds of conversations share one API: direct dialogs (thread_id > 0) and team chats
of a group — coach, athletes and parents — addressed as thread_id = -group_id.

WebSocket protocol (JSON frames), endpoint: /api/v1/ws?token=<JWT>

client -> server
    {"type": "ping"}
    {"type": "message", "thread_id": 1, "body": "Привет", "client_id": "tmp-123"}
    {"type": "typing", "thread_id": 1}
    {"type": "read", "thread_id": 1}

server -> client
    {"type": "hello", "user_id": 5, "online": [3, 7]}
    {"type": "pong"}
    {"type": "message", "message": {...}, "client_id": "tmp-123"}
    {"type": "typing", "thread_id": 1, "user_id": 3}
    {"type": "read", "thread_id": 1, "user_id": 3}
    {"type": "presence", "user_id": 3, "online": true}
    {"type": "error", "detail": "..."}
"""

import logging

import jwt
from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import or_, select

from app.api.deps import DB, MemberCtx
from app.core.database import SessionLocal
from app.core.enums import ClubStatus
from app.core.security import decode_token
from app.models import ChatMessage, ChatThread, Group, GroupChatMessage, User
from app.schemas.chat import ChatUser, GroupBrief, MessageCreate, MessageRead, ThreadCreate, ThreadRead
from app.services import chat as svc
from app.services.realtime import manager

router = APIRouter(tags=["Chat"])
log = logging.getLogger("grandfit.chat")


def _chat_user(u: User, subtitle: str | None = None) -> ChatUser:
    return ChatUser(id=u.id, full_name=u.full_name, role=u.role, subtitle=subtitle, online=manager.is_online(u.id))


def _thread_read(db, thread: ChatThread, user_id: int, unread: dict[int, int]) -> ThreadRead:
    last = db.scalar(
        select(ChatMessage).where(ChatMessage.thread_id == thread.id).order_by(ChatMessage.id.desc()).limit(1)
    )
    peer = thread.peer_of(user_id)
    return ThreadRead(
        id=thread.id,
        peer=_chat_user(peer, svc.subtitles(db, [peer]).get(peer.id)),
        last_message=MessageRead.model_validate(last) if last else None,
        unread=unread.get(thread.id, 0),
        last_message_at=thread.last_message_at,
    )


_last_offline_email: dict[tuple[int, int], float] = {}
OFFLINE_EMAIL_COOLDOWN = 15 * 60  # seconds per (thread, recipient)


def _email_if_offline(message: ChatMessage, thread: ChatThread) -> None:
    """Recipient is not online -> one email per thread every 15 minutes (no spam)."""
    import time

    from app.services import email as mail

    if not mail.events_enabled():
        return
    recipient = thread.peer_of(message.sender_id)
    sender = thread.peer_of(recipient.id)
    from app.services.preferences import wants_email

    if manager.is_online(recipient.id) or not wants_email(recipient, "chat"):
        return
    key = (thread.id, recipient.id)
    now = time.monotonic()
    if now - _last_offline_email.get(key, -OFFLINE_EMAIL_COOLDOWN) < OFFLINE_EMAIL_COOLDOWN:
        return
    _last_offline_email[key] = now
    preview = message.body if len(message.body) <= 400 else message.body[:400] + "…"
    mail.queue(
        recipient.email,
        f"Новое сообщение от {sender.full_name}",
        f"{sender.full_name} написал(а) вам",
        preview,
        club_id=thread.club_id,
        kind="chat",
        cta_label="Ответить",
        cta_path=f"/chat?thread={thread.id}",
    )


_last_chat_push: dict[tuple[int, int], float] = {}
CHAT_PUSH_COOLDOWN = 60  # seconds per (thread, recipient): a burst of messages = one push


def _push_if_offline(message: ChatMessage, thread: ChatThread) -> None:
    import time

    from app.core.database import SessionLocal
    from app.services import push

    recipient = thread.peer_of(message.sender_id)
    if manager.is_online(recipient.id):
        return
    key = (thread.id, recipient.id)
    now = time.monotonic()
    if now - _last_chat_push.get(key, -CHAT_PUSH_COOLDOWN) < CHAT_PUSH_COOLDOWN:
        return
    _last_chat_push[key] = now
    sender = thread.peer_of(recipient.id)
    preview = message.body if len(message.body) <= 140 else message.body[:140] + "…"
    with SessionLocal() as db:
        push.send(db, [recipient.id], sender.full_name, preview, url=f"/chat?thread={thread.id}", tag=f"chat-{thread.id}")


async def _deliver(message: ChatMessage, thread: ChatThread, client_id: str | None = None) -> None:
    payload = {
        "type": "message",
        "message": MessageRead.model_validate(message).model_dump(mode="json"),
        "client_id": client_id,
    }
    await manager.send_many([thread.user_a_id, thread.user_b_id], payload)
    _email_if_offline(message, thread)
    try:
        _push_if_offline(message, thread)
    except Exception:  # pragma: no cover - push must never break the chat
        logging.getLogger("grandfit.push").exception("chat push failed")


# ---------------------------------------------------------------- team chats
def _group_msg(m: GroupChatMessage, reads: dict[int, int] | None = None) -> MessageRead:
    read_at = None
    if reads is not None and any(uid != m.sender_id and last >= m.id for uid, last in reads.items()):
        read_at = m.created_at  # someone in the team has seen it
    return MessageRead(id=m.id, thread_id=-m.group_id, sender_id=m.sender_id, sender_name=m.sender.full_name, body=m.body, created_at=m.created_at, read_at=read_at)


def _group_thread(db, group: Group, unread: dict[int, int]) -> ThreadRead:
    last = db.scalar(select(GroupChatMessage).where(GroupChatMessage.group_id == group.id).order_by(GroupChatMessage.id.desc()).limit(1))
    return ThreadRead(
        id=-group.id,
        kind="group",
        title=group.name,
        group=GroupBrief(id=group.id, name=group.name, members=len(svc.group_member_ids(db, group))),
        last_message=_group_msg(last) if last else None,
        unread=unread.get(-group.id, 0),
        last_message_at=last.created_at if last else group.created_at,
    )


async def _deliver_group(message: GroupChatMessage, members: set[int], client_id: str | None = None) -> None:
    payload = {"type": "message", "message": _group_msg(message).model_dump(mode="json"), "client_id": client_id}
    await manager.send_many(members | {message.sender_id}, payload)


# ---------------------------------------------------------------- REST
@router.get("/chat/contacts", response_model=list[ChatUser], summary="С кем можно начать диалог")
def contacts(ctx: MemberCtx, db: DB):
    ids = svc.contact_ids(db, ctx.user)
    users = db.scalars(select(User).where(User.id.in_(ids)).order_by(User.role, User.full_name)).all()
    subs = svc.subtitles(db, users)
    return [_chat_user(u, subs.get(u.id)) for u in users]


@router.get("/chat/threads", response_model=list[ThreadRead])
def threads(ctx: MemberCtx, db: DB):
    uid = ctx.user.id
    rows = db.scalars(
        select(ChatThread)
        .where(ChatThread.club_id == ctx.club_id, or_(ChatThread.user_a_id == uid, ChatThread.user_b_id == uid))
        .order_by(ChatThread.last_message_at.desc())
    ).all()
    unread = svc.unread_counts(db, uid)
    direct = [_thread_read(db, t, uid, unread) for t in rows]
    gids = svc.group_ids_for_user(db, ctx.user)
    g_unread = svc.group_unread_counts(db, ctx.user, gids)
    teams = [_group_thread(db, g, g_unread) for g in db.scalars(select(Group).where(Group.id.in_(gids))).all()]
    # conversations with recent activity first; empty team chats stay visible at the end
    return sorted(direct + teams, key=lambda t: (t.last_message is not None, t.last_message_at), reverse=True)


@router.get("/chat/threads/{thread_id}/members", response_model=list[ChatUser], summary="Участники чата команды")
def thread_members(thread_id: int, ctx: MemberCtx, db: DB):
    if thread_id > 0:
        thread = svc.get_thread_for(db, ctx.user.id, thread_id)
        users = [thread.user_a, thread.user_b]
    else:
        group = svc.get_group_for(db, ctx.user, -thread_id)
        users = db.scalars(select(User).where(User.id.in_(svc.group_member_ids(db, group))).order_by(User.role, User.full_name)).all()
    subs = svc.subtitles(db, users)
    return [_chat_user(u, subs.get(u.id)) for u in users]


@router.post("/chat/threads", response_model=ThreadRead, summary="Открыть (или создать) диалог с пользователем")
def open_thread(payload: ThreadCreate, ctx: MemberCtx, db: DB):
    thread = svc.get_or_create_thread(db, ctx.user, payload.user_id)
    return _thread_read(db, thread, ctx.user.id, svc.unread_counts(db, ctx.user.id))


@router.get("/chat/threads/{thread_id}/messages", response_model=list[MessageRead])
def messages(
    thread_id: int,
    ctx: MemberCtx,
    db: DB,
    before_id: int | None = None,
    limit: int = Query(50, ge=1, le=200),
):
    if thread_id < 0:
        group = svc.get_group_for(db, ctx.user, -thread_id)
        gstmt = select(GroupChatMessage).where(GroupChatMessage.group_id == group.id)
        if before_id:
            gstmt = gstmt.where(GroupChatMessage.id < before_id)
        rows = db.scalars(gstmt.order_by(GroupChatMessage.id.desc()).limit(limit)).all()
        reads = svc.group_read_marks(db, group.id)
        return [_group_msg(m, reads) for m in reversed(rows)]
    svc.get_thread_for(db, ctx.user.id, thread_id)
    stmt = select(ChatMessage).where(ChatMessage.thread_id == thread_id)
    if before_id:
        stmt = stmt.where(ChatMessage.id < before_id)
    rows = db.scalars(stmt.order_by(ChatMessage.id.desc()).limit(limit)).all()
    return list(reversed(rows))


@router.post("/chat/threads/{thread_id}/messages", response_model=MessageRead, status_code=201)
async def send_message(thread_id: int, payload: MessageCreate, ctx: MemberCtx, db: DB):
    if thread_id < 0:
        gmsg, members = await run_in_threadpool(svc.save_group_message, db, ctx.user, -thread_id, payload.body)
        await _deliver_group(gmsg, members)
        return _group_msg(gmsg)
    msg, thread = await run_in_threadpool(svc.save_message, db, ctx.user.id, thread_id, payload.body)
    await _deliver(msg, thread)
    return msg


@router.post("/chat/threads/{thread_id}/read", status_code=204)
async def read_thread(thread_id: int, ctx: MemberCtx, db: DB):
    if thread_id < 0:
        group, changed = await run_in_threadpool(svc.mark_group_read, db, ctx.user, -thread_id)
        if changed:
            members = await run_in_threadpool(svc.group_member_ids, db, group)
            await manager.send_many(members - {ctx.user.id}, {"type": "read", "thread_id": thread_id, "user_id": ctx.user.id})
        return
    thread, changed = await run_in_threadpool(svc.mark_read, db, ctx.user.id, thread_id)
    if changed:
        await manager.send_to(thread.peer_of(ctx.user.id).id, {"type": "read", "thread_id": thread.id, "user_id": ctx.user.id})


@router.get("/chat/unread", summary="Количество непрочитанных сообщений")
def unread(ctx: MemberCtx, db: DB):
    counts = svc.unread_counts(db, ctx.user.id) | svc.group_unread_counts(db, ctx.user)
    return {"total": sum(counts.values()), "threads": counts}


# ---------------------------------------------------------------- WebSocket
def _authenticate(token: str) -> tuple[int, int] | None:
    try:
        user_id = int(decode_token(token)["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None
    with SessionLocal() as db:
        user = db.get(User, user_id)
        if user is None or not user.is_active or user.club_id is None:
            return None
        if user.club and user.club.status in (ClubStatus.suspended, ClubStatus.cancelled):
            return None
        return user.id, user.club_id


def _ws_save(user_id: int, thread_id: int, body: str):
    with SessionLocal() as db:
        if thread_id < 0:
            msg, members = svc.save_group_message(db, db.get(User, user_id), -thread_id, body)
            msg.sender  # noqa: B018 — load before the session closes
            return msg, members
        return svc.save_message(db, user_id, thread_id, body)


def _ws_read(user_id: int, thread_id: int) -> tuple[set[int], bool]:
    """Who should hear about the read receipt, and whether anything changed."""
    with SessionLocal() as db:
        if thread_id < 0:
            group, changed = svc.mark_group_read(db, db.get(User, user_id), -thread_id)
            return (svc.group_member_ids(db, group) - {user_id}) if changed else set(), changed
        thread, changed = svc.mark_read(db, user_id, thread_id)
        return {thread.peer_of(user_id).id}, bool(changed)


def _ws_peers(user_id: int, thread_id: int) -> set[int]:
    with SessionLocal() as db:
        if thread_id < 0:
            user = db.get(User, user_id)
            if -thread_id not in svc.group_ids_for_user(db, user):
                return set()
            return svc.group_member_ids(db, db.get(Group, -thread_id)) - {user_id}
        thread = db.get(ChatThread, thread_id)
        return {thread.peer_of(user_id).id} if thread and thread.has(user_id) else set()


@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket, token: str = Query(...)):
    auth = await run_in_threadpool(_authenticate, token)
    if auth is None:
        await websocket.close(code=4401)
        return
    user_id, club_id = auth
    await manager.connect(websocket, user_id, club_id)
    await websocket.send_json({"type": "hello", "user_id": user_id, "online": manager.online_in_club(club_id)})
    try:
        while True:
            data = await websocket.receive_json()
            kind = data.get("type")
            thread_id = data.get("thread_id")
            try:
                if kind == "ping":
                    await websocket.send_json({"type": "pong"})
                elif kind == "message" and thread_id:
                    tid = int(thread_id)
                    saved, target = await run_in_threadpool(_ws_save, user_id, tid, str(data.get("body", "")))
                    if tid < 0:
                        await _deliver_group(saved, target, data.get("client_id"))
                    else:
                        await _deliver(saved, target, data.get("client_id"))
                elif kind == "typing" and thread_id:
                    peers = await run_in_threadpool(_ws_peers, user_id, int(thread_id))
                    await manager.send_many(peers, {"type": "typing", "thread_id": int(thread_id), "user_id": user_id})
                elif kind == "read" and thread_id:
                    peers, changed = await run_in_threadpool(_ws_read, user_id, int(thread_id))
                    if changed:
                        await manager.send_many(peers, {"type": "read", "thread_id": int(thread_id), "user_id": user_id})
            except HTTPException as exc:
                await websocket.send_json({"type": "error", "detail": exc.detail, "client_id": data.get("client_id")})
    except WebSocketDisconnect:
        pass
    except Exception:  # pragma: no cover
        log.exception("websocket error")
    finally:
        await manager.disconnect(websocket, user_id)