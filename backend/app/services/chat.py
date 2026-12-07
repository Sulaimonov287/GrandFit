"""Chat business rules: who may talk to whom, threads and messages (sync DB layer)."""

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select, update
from sqlalchemy.orm import Session

from app.core.enums import ADMIN_ROLES, STAFF_ROLES, Role
from app.models import Athlete, ChatMessage, ChatThread, Coach, Group, GroupChatMessage, GroupChatRead, GroupMember, User, parent_links
from app.models.base import now_local


def _coach_user_ids_for_athletes(db: Session, athlete_ids: list[int]) -> set[int]:
    if not athlete_ids:
        return set()
    rows = db.scalars(
        select(Coach.user_id)
        .join(Group, Group.coach_id == Coach.id)
        .join(GroupMember, GroupMember.group_id == Group.id)
        .where(GroupMember.athlete_id.in_(athlete_ids), Coach.user_id.is_not(None))
    )
    return set(rows)


def _teammate_ids(db: Session, athlete_ids: list[int]) -> set[int]:
    """Athletes who share at least one group with the given athletes."""
    if not athlete_ids:
        return set()
    groups = select(GroupMember.group_id).where(GroupMember.athlete_id.in_(athlete_ids))
    return set(db.scalars(select(GroupMember.athlete_id).where(GroupMember.group_id.in_(groups)))) - set(athlete_ids)


def contact_ids(db: Session, user: User) -> set[int]:
    """Users the current user is allowed to start a conversation with."""
    club_id = user.club_id
    admins = set(
        db.scalars(
            select(User.id).where(User.club_id == club_id, User.role.in_(list(ADMIN_ROLES)), User.is_active.is_(True))
        )
    )
    if user.role in ADMIN_ROLES:
        ids = set(db.scalars(select(User.id).where(User.club_id == club_id, User.is_active.is_(True))))
    elif user.role == Role.coach:
        staff = set(
            db.scalars(
                select(User.id).where(User.club_id == club_id, User.role.in_(list(STAFF_ROLES)), User.is_active.is_(True))
            )
        )
        coach_id = db.scalar(select(Coach.id).where(Coach.user_id == user.id))
        athlete_ids = list(
            db.scalars(
                select(GroupMember.athlete_id).join(Group).where(Group.coach_id == coach_id, Group.club_id == club_id)
            )
        )
        athlete_users = set(db.scalars(select(Athlete.user_id).where(Athlete.id.in_(athlete_ids), Athlete.user_id.is_not(None))))
        parents = set(db.scalars(select(parent_links.c.parent_user_id).where(parent_links.c.athlete_id.in_(athlete_ids))))
        ids = staff | athlete_users | parents
    elif user.role == Role.athlete:
        athlete_ids = list(db.scalars(select(Athlete.id).where(Athlete.user_id == user.id)))
        mates = _teammate_ids(db, athlete_ids)
        teammates = set(db.scalars(select(Athlete.user_id).where(Athlete.id.in_(mates), Athlete.user_id.is_not(None))))
        ids = admins | _coach_user_ids_for_athletes(db, athlete_ids) | teammates
    elif user.role == Role.parent:
        child_ids = list(db.scalars(select(parent_links.c.athlete_id).where(parent_links.c.parent_user_id == user.id)))
        mates = _teammate_ids(db, child_ids)
        other_parents = set(db.scalars(select(parent_links.c.parent_user_id).where(parent_links.c.athlete_id.in_(mates))))
        ids = admins | _coach_user_ids_for_athletes(db, child_ids) | other_parents
    else:
        ids = set()
    ids.discard(user.id)
    return ids


def subtitles(db: Session, users: list[User]) -> dict[int, str]:
    """Short descriptions for the contact list (coach specialization, athlete groups...)."""
    ids = [u.id for u in users]
    result: dict[int, str] = {}
    for uid, spec in db.execute(select(Coach.user_id, Coach.specialization).where(Coach.user_id.in_(ids))):
        if spec:
            result[uid] = spec
    for uid, gname in db.execute(
        select(Athlete.user_id, Group.name)
        .join(GroupMember, GroupMember.athlete_id == Athlete.id)
        .join(Group, Group.id == GroupMember.group_id)
        .where(Athlete.user_id.in_(ids))
    ):
        result[uid] = f"{result[uid]}, {gname}" if uid in result else gname
    for uid, child in db.execute(
        select(parent_links.c.parent_user_id, Athlete.full_name)
        .join(Athlete, Athlete.id == parent_links.c.athlete_id)
        .where(parent_links.c.parent_user_id.in_(ids))
    ):
        result[uid] = f"{result[uid]}, {child}" if uid in result else f"Родитель: {child}"
    return result


def get_or_create_thread(db: Session, user: User, peer_id: int) -> ChatThread:
    if peer_id not in contact_ids(db, user):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Вы не можете написать этому пользователю")
    a, b = sorted((user.id, peer_id))
    thread = db.scalar(select(ChatThread).where(ChatThread.user_a_id == a, ChatThread.user_b_id == b))
    if thread is None:
        thread = ChatThread(club_id=user.club_id, user_a_id=a, user_b_id=b)
        db.add(thread)
        db.commit()
        db.refresh(thread)
    return thread


def get_thread_for(db: Session, user_id: int, thread_id: int) -> ChatThread:
    thread = db.get(ChatThread, thread_id)
    if thread is None or not thread.has(user_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Диалог не найден")
    return thread


def save_message(db: Session, user_id: int, thread_id: int, body: str) -> tuple[ChatMessage, ChatThread]:
    body = body.strip()
    if not body:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Пустое сообщение")
    thread = get_thread_for(db, user_id, thread_id)
    msg = ChatMessage(thread_id=thread.id, sender_id=user_id, body=body[:4000])
    thread.last_message_at = now_local()
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return msg, thread


def mark_read(db: Session, user_id: int, thread_id: int) -> tuple[ChatThread, int]:
    thread = get_thread_for(db, user_id, thread_id)
    res = db.execute(
        update(ChatMessage)
        .where(ChatMessage.thread_id == thread.id, ChatMessage.sender_id != user_id, ChatMessage.read_at.is_(None))
        .values(read_at=now_local())
    )
    db.commit()
    return thread, res.rowcount or 0


def unread_counts(db: Session, user_id: int) -> dict[int, int]:
    threads = select(ChatThread.id).where(or_(ChatThread.user_a_id == user_id, ChatThread.user_b_id == user_id))
    return dict(
        db.execute(
            select(ChatMessage.thread_id, func.count(ChatMessage.id))
            .where(
                ChatMessage.thread_id.in_(threads),
                ChatMessage.sender_id != user_id,
                ChatMessage.read_at.is_(None),
            )
            .group_by(ChatMessage.thread_id)
        ).all()
    )


# ---------------------------------------------------------------- team chats
# A team chat belongs to a group; members are the group's coach, its athletes (with an
# account) and their parents. In the API it is addressed as thread_id = -group_id.
def group_ids_for_user(db: Session, user: User) -> list[int]:
    ids: set[int] = set()
    coach_id = db.scalar(select(Coach.id).where(Coach.user_id == user.id))
    if coach_id:
        ids |= set(db.scalars(select(Group.id).where(Group.coach_id == coach_id, Group.club_id == user.club_id)))
    athlete_ids = list(db.scalars(select(Athlete.id).where(Athlete.user_id == user.id)))
    athlete_ids += list(db.scalars(select(parent_links.c.athlete_id).where(parent_links.c.parent_user_id == user.id)))
    if athlete_ids:
        ids |= set(db.scalars(select(GroupMember.group_id).where(GroupMember.athlete_id.in_(athlete_ids))))
    if not ids:
        return []
    return list(db.scalars(select(Group.id).where(Group.id.in_(ids), Group.is_active.is_(True), Group.club_id == user.club_id)))


def group_member_ids(db: Session, group: Group) -> set[int]:
    athlete_ids = [m.athlete_id for m in group.members]
    ids = set(db.scalars(select(Athlete.user_id).where(Athlete.id.in_(athlete_ids), Athlete.user_id.is_not(None))))
    ids |= set(db.scalars(select(parent_links.c.parent_user_id).where(parent_links.c.athlete_id.in_(athlete_ids))))
    if group.coach_id:
        coach_user = db.scalar(select(Coach.user_id).where(Coach.id == group.coach_id))
        if coach_user:
            ids.add(coach_user)
    active = set(db.scalars(select(User.id).where(User.id.in_(ids), User.is_active.is_(True))))
    return active


def get_group_for(db: Session, user: User, group_id: int) -> Group:
    group = db.get(Group, group_id)
    if group is None or group.club_id != user.club_id or group_id not in group_ids_for_user(db, user):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Чат команды не найден")
    return group


def save_group_message(db: Session, user: User, group_id: int, body: str) -> tuple[GroupChatMessage, set[int]]:
    body = body.strip()
    if not body:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Пустое сообщение")
    group = get_group_for(db, user, group_id)
    msg = GroupChatMessage(club_id=group.club_id, group_id=group.id, sender_id=user.id, body=body[:4000])
    db.add(msg)
    db.flush()
    _set_read(db, group.id, user.id, msg.id)  # own message is read
    db.commit()
    db.refresh(msg)
    return msg, group_member_ids(db, group)


def _set_read(db: Session, group_id: int, user_id: int, last_id: int) -> bool:
    row = db.scalar(select(GroupChatRead).where(GroupChatRead.group_id == group_id, GroupChatRead.user_id == user_id))
    if row is None:
        db.add(GroupChatRead(group_id=group_id, user_id=user_id, last_read_id=last_id))
        return True
    if last_id > row.last_read_id:
        row.last_read_id = last_id
        return True
    return False


def mark_group_read(db: Session, user: User, group_id: int) -> tuple[Group, bool]:
    group = get_group_for(db, user, group_id)
    last = db.scalar(select(func.max(GroupChatMessage.id)).where(GroupChatMessage.group_id == group.id)) or 0
    changed = _set_read(db, group.id, user.id, last)
    db.commit()
    return group, changed


def group_unread_counts(db: Session, user: User, group_ids: list[int] | None = None) -> dict[int, int]:
    """{-group_id: unread} — keyed like thread ids."""
    gids = group_ids if group_ids is not None else group_ids_for_user(db, user)
    if not gids:
        return {}
    reads = dict(db.execute(select(GroupChatRead.group_id, GroupChatRead.last_read_id).where(GroupChatRead.user_id == user.id, GroupChatRead.group_id.in_(gids))).all())
    out: dict[int, int] = {}
    for gid in gids:
        n = db.scalar(
            select(func.count(GroupChatMessage.id)).where(
                GroupChatMessage.group_id == gid, GroupChatMessage.id > reads.get(gid, 0), GroupChatMessage.sender_id != user.id
            )
        )
        if n:
            out[-gid] = n
    return out


def group_read_marks(db: Session, group_id: int) -> dict[int, int]:
    """{user_id: last_read_id} for the read ticks on own messages."""
    return dict(db.execute(select(GroupChatRead.user_id, GroupChatRead.last_read_id).where(GroupChatRead.group_id == group_id)).all())
