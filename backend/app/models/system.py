"""Platform plumbing: web push subscriptions, server error journal, sent reminders."""

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.base import IdMixin, TimestampMixin, now_local


class PushSubscription(IdMixin, TimestampMixin, Base):
    """One browser / installed app of a user that accepted notifications (Web Push)."""

    __tablename__ = "push_subscriptions"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    endpoint: Mapped[str] = mapped_column(String(1000), unique=True)
    p256dh: Mapped[str] = mapped_column(String(200))
    auth: Mapped[str] = mapped_column(String(100))
    user_agent: Mapped[str | None] = mapped_column(String(300))
    last_success_at: Mapped[datetime | None] = mapped_column(DateTime)


class ErrorEvent(IdMixin, Base):
    """Server errors grouped by signature: the same error repeating only bumps the counter."""

    __tablename__ = "error_events"

    signature: Mapped[str] = mapped_column(String(64), unique=True)
    source: Mapped[str] = mapped_column(String(120))  # "GET /api/v1/..." or logger name
    error_type: Mapped[str] = mapped_column(String(160))
    message: Mapped[str] = mapped_column(Text)
    traceback: Mapped[str | None] = mapped_column(Text)
    count: Mapped[int] = mapped_column(Integer, default=1)
    first_seen: Mapped[datetime] = mapped_column(DateTime, default=now_local)
    last_seen: Mapped[datetime] = mapped_column(DateTime, default=now_local, index=True)
    resolved: Mapped[bool] = mapped_column(default=False)


class SessionReminder(IdMixin, Base):
    """'Training in 1 hour' already sent to this user for this session (no duplicates)."""

    __tablename__ = "session_reminders"
    __table_args__ = (UniqueConstraint("session_id", "user_id"),)

    session_id: Mapped[int] = mapped_column(ForeignKey("training_sessions.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    sent_at: Mapped[datetime] = mapped_column(DateTime, default=now_local)


class EmailCode(IdMixin, TimestampMixin, Base):
    """One-time 6-digit code sent by email (confirm the address / change it). Only a hash is stored."""

    __tablename__ = "email_codes"

    # NULL while registering: the account does not exist until the code is confirmed
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    purpose: Mapped[str] = mapped_column(String(20), default="verify")  # register | verify | change
    email: Mapped[str] = mapped_column(String(160), index=True)  # where the code went
    ip: Mapped[str | None] = mapped_column(String(64))
    code_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    used_at: Mapped[datetime | None] = mapped_column(DateTime)
