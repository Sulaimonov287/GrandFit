from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.core.enums import ApplicationStatus
from app.models.base import IdMixin, TenantMixin, TimestampMixin, enum_col
from app.models.user import User


class CoachApplication(IdMixin, TenantMixin, TimestampMixin, Base):
    """
    Self-registration of a coach. The user account exists but stays inactive
    until a club admin approves the application.
    """

    __tablename__ = "coach_applications"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    direction_id: Mapped[int | None] = mapped_column(ForeignKey("sport_directions.id", ondelete="SET NULL"))
    specialization: Mapped[str | None] = mapped_column(String(200))
    experience_years: Mapped[int] = mapped_column(default=0)
    message: Mapped[str | None] = mapped_column(Text)
    status: Mapped[ApplicationStatus] = mapped_column(enum_col(ApplicationStatus), default=ApplicationStatus.pending, index=True)
    reviewed_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime)
    reject_reason: Mapped[str | None] = mapped_column(String(300))
    group_id: Mapped[int | None] = mapped_column(ForeignKey("groups.id", ondelete="SET NULL"))

    user: Mapped[User] = relationship(foreign_keys=[user_id], lazy="joined")


class ClubApplication(IdMixin, TimestampMixin, Base):
    """
    Application to open a new club. The club and its owner account are created right
    away but stay closed (club.status=pending, owner inactive) until a platform
    super admin approves the application.
    """

    __tablename__ = "club_applications"

    club_id: Mapped[int] = mapped_column(ForeignKey("clubs.id", ondelete="CASCADE"), unique=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), unique=True)
    city: Mapped[str | None] = mapped_column(String(120))
    sports: Mapped[str | None] = mapped_column(String(300))
    message: Mapped[str | None] = mapped_column(Text)
    status: Mapped[ApplicationStatus] = mapped_column(enum_col(ApplicationStatus), default=ApplicationStatus.pending, index=True)
    reviewed_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime)
    reject_reason: Mapped[str | None] = mapped_column(String(300))

    user: Mapped[User] = relationship(foreign_keys=[user_id], lazy="joined")
    club: Mapped["Club"] = relationship(lazy="joined")  # noqa: F821
