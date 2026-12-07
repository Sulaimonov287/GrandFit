from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import IdMixin, TenantMixin, TimestampMixin, now_local
from app.models.user import User


class ChatThread(IdMixin, TenantMixin, TimestampMixin, Base):
    """Direct conversation between two users. Pair is normalized: user_a_id < user_b_id."""

    __tablename__ = "chat_threads"
    __table_args__ = (
        UniqueConstraint("user_a_id", "user_b_id"),
        CheckConstraint("user_a_id < user_b_id", name="ck_chat_pair_order"),
    )

    user_a_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    user_b_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    last_message_at: Mapped[datetime] = mapped_column(DateTime, default=now_local, index=True)

    user_a: Mapped[User] = relationship(foreign_keys=[user_a_id], lazy="joined")
    user_b: Mapped[User] = relationship(foreign_keys=[user_b_id], lazy="joined")

    def peer_of(self, user_id: int) -> User:
        return self.user_b if self.user_a_id == user_id else self.user_a

    def has(self, user_id: int) -> bool:
        return user_id in (self.user_a_id, self.user_b_id)


class ChatMessage(IdMixin, Base):
    __tablename__ = "chat_messages"

    thread_id: Mapped[int] = mapped_column(ForeignKey("chat_threads.id", ondelete="CASCADE"), index=True)
    sender_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now_local, index=True)
    read_at: Mapped[datetime | None] = mapped_column(DateTime)


class GroupChatMessage(IdMixin, TenantMixin, Base):
    """Message in a team chat. Every group (team) has one chat: coach, athletes and parents.

    In the API a team chat is addressed as thread_id = -group_id, so direct and team
    conversations share one list, one URL scheme and one realtime protocol.
    """

    __tablename__ = "group_chat_messages"

    group_id: Mapped[int] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), index=True)
    sender_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now_local, index=True)

    sender: Mapped[User] = relationship(lazy="joined")


class GroupChatRead(IdMixin, Base):
    """How far each member has read a team chat (last seen message id)."""

    __tablename__ = "group_chat_reads"
    __table_args__ = (UniqueConstraint("group_id", "user_id"),)

    group_id: Mapped[int] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    last_read_id: Mapped[int] = mapped_column(default=0)
