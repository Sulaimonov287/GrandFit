from sqlalchemy import ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, JSONType
from app.core.enums import EmailStatus
from app.models.base import IdMixin, TimestampMixin, enum_col
from app.models.user import User


class Broadcast(IdMixin, TimestampMixin, Base):
    """A message sent by staff to many users (in-app and/or email)."""

    __tablename__ = "broadcasts"

    club_id: Mapped[int] = mapped_column(ForeignKey("clubs.id", ondelete="CASCADE"), index=True)
    author_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    subject: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(Text)
    audience: Mapped[dict] = mapped_column(JSONType, default=dict)
    channels: Mapped[list] = mapped_column(JSONType, default=list)
    recipients_count: Mapped[int] = mapped_column(default=0)
    emails_queued: Mapped[int] = mapped_column(default=0)

    author: Mapped[User | None] = relationship(lazy="joined")


class EmailLog(IdMixin, TimestampMixin, Base):
    """Delivery journal: every email attempt with its outcome."""

    __tablename__ = "email_logs"

    club_id: Mapped[int | None] = mapped_column(ForeignKey("clubs.id", ondelete="CASCADE"), index=True)
    broadcast_id: Mapped[int | None] = mapped_column(ForeignKey("broadcasts.id", ondelete="SET NULL"), index=True)
    to_email: Mapped[str] = mapped_column(String(200))
    subject: Mapped[str] = mapped_column(String(200))
    kind: Mapped[str] = mapped_column(String(40), default="event")
    status: Mapped[EmailStatus] = mapped_column(enum_col(EmailStatus), index=True)
    error: Mapped[str | None] = mapped_column(String(500))
