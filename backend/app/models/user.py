from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, JSONType
from app.core.enums import Role
from app.models.base import IdMixin, TimestampMixin, enum_col
from app.models.platform import Club


class User(IdMixin, TimestampMixin, Base):
    __tablename__ = "users"

    # NULL only for platform super admins.
    club_id: Mapped[int | None] = mapped_column(ForeignKey("clubs.id", ondelete="CASCADE"), index=True)
    email: Mapped[str] = mapped_column(String(160), unique=True, index=True)
    hashed_password: Mapped[str] = mapped_column(String(200))
    full_name: Mapped[str] = mapped_column(String(160))
    phone: Mapped[str | None] = mapped_column(String(40))
    role: Mapped[Role] = mapped_column(enum_col(Role), index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    telegram_chat_id: Mapped[str | None] = mapped_column(String(64))
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime)
    # set when the person typed in the code we emailed: only then the address gets notification emails
    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime)
    # {"email": {"reminders": false, ...}} — missing keys fall back to the defaults in services/preferences.py
    notify_prefs: Mapped[dict | None] = mapped_column(JSONType)

    club: Mapped[Club | None] = relationship(lazy="joined")

    @property
    def email_verified(self) -> bool:
        return self.email_verified_at is not None
