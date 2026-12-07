from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, JSONType
from app.models.base import IdMixin, TimestampMixin, now_local


class AssistantConversation(IdMixin, TimestampMixin, Base):
    """A user's chat with the AI assistant (history is private to that user)."""

    __tablename__ = "assistant_conversations"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    club_id: Mapped[int | None] = mapped_column(ForeignKey("clubs.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(120), default="Новый диалог")
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=now_local, index=True)

    messages: Mapped[list["AssistantMessage"]] = relationship(
        cascade="all, delete-orphan", order_by=lambda: AssistantMessage.id, lazy="selectin"
    )


class AssistantMessage(IdMixin, TimestampMixin, Base):
    __tablename__ = "assistant_messages"

    conversation_id: Mapped[int] = mapped_column(ForeignKey("assistant_conversations.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(16))  # user | assistant
    content: Mapped[str] = mapped_column(Text)
    tools_used: Mapped[list] = mapped_column(JSONType, default=list)  # names of tools called while answering
