from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.enums import AttendanceStatus, CheckInMethod, GroupLevel, MemberRole, SessionStatus
from app.core.database import Base
from app.models.base import IdMixin, TenantMixin, TimestampMixin, enum_col, now_local
from app.models.people import Athlete


class Group(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "groups"

    branch_id: Mapped[int | None] = mapped_column(ForeignKey("branches.id", ondelete="SET NULL"))
    direction_id: Mapped[int] = mapped_column(ForeignKey("sport_directions.id", ondelete="CASCADE"), index=True)
    coach_id: Mapped[int | None] = mapped_column(ForeignKey("coaches.id", ondelete="SET NULL"), index=True)
    hall_id: Mapped[int | None] = mapped_column(ForeignKey("halls.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(120))
    level: Mapped[GroupLevel] = mapped_column(enum_col(GroupLevel), default=GroupLevel.beginner)
    age_min: Mapped[int | None] = mapped_column()
    age_max: Mapped[int | None] = mapped_column()
    capacity: Mapped[int] = mapped_column(default=20)
    is_team: Mapped[bool] = mapped_column(default=False)
    description: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(default=True)

    members: Mapped[list["GroupMember"]] = relationship(
        back_populates="group", cascade="all, delete-orphan", lazy="selectin"
    )


class GroupMember(IdMixin, Base):
    __tablename__ = "group_members"
    __table_args__ = (UniqueConstraint("group_id", "athlete_id"),)

    group_id: Mapped[int] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), index=True)
    athlete_id: Mapped[int] = mapped_column(ForeignKey("athletes.id", ondelete="CASCADE"), index=True)
    role: Mapped[MemberRole] = mapped_column(enum_col(MemberRole), default=MemberRole.member)
    jersey_number: Mapped[int | None] = mapped_column()
    joined_at: Mapped[date] = mapped_column(Date, default=date.today)

    group: Mapped[Group] = relationship(back_populates="members")
    athlete: Mapped[Athlete] = relationship(lazy="joined")


class TrainingSession(IdMixin, TenantMixin, TimestampMixin, Base):
    """Одно занятие в расписании."""

    __tablename__ = "training_sessions"

    group_id: Mapped[int | None] = mapped_column(ForeignKey("groups.id", ondelete="CASCADE"), index=True)
    direction_id: Mapped[int | None] = mapped_column(ForeignKey("sport_directions.id", ondelete="SET NULL"))
    coach_id: Mapped[int | None] = mapped_column(ForeignKey("coaches.id", ondelete="SET NULL"), index=True)
    hall_id: Mapped[int | None] = mapped_column(ForeignKey("halls.id", ondelete="SET NULL"), index=True)
    title: Mapped[str] = mapped_column(String(160))
    start_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    end_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    capacity: Mapped[int | None] = mapped_column()
    is_public: Mapped[bool] = mapped_column(default=True)  # видна на публичной странице для записи
    status: Mapped[SessionStatus] = mapped_column(enum_col(SessionStatus), default=SessionStatus.scheduled)
    notes: Mapped[str | None] = mapped_column(Text)


class Booking(IdMixin, TimestampMixin, Base):
    """Запись спортсмена на конкретное занятие (для свободных/персональных занятий)."""

    __tablename__ = "bookings"
    __table_args__ = (UniqueConstraint("session_id", "athlete_id"),)

    session_id: Mapped[int] = mapped_column(ForeignKey("training_sessions.id", ondelete="CASCADE"), index=True)
    athlete_id: Mapped[int] = mapped_column(ForeignKey("athletes.id", ondelete="CASCADE"), index=True)

    athlete: Mapped[Athlete] = relationship(lazy="joined")


class WaitlistEntry(IdMixin, TimestampMixin, Base):
    """Очередь на занятие без свободных мест: первый в очереди получает место, когда кто-то отменит запись."""

    __tablename__ = "waitlist_entries"
    __table_args__ = (UniqueConstraint("session_id", "athlete_id"),)

    session_id: Mapped[int] = mapped_column(ForeignKey("training_sessions.id", ondelete="CASCADE"), index=True)
    athlete_id: Mapped[int] = mapped_column(ForeignKey("athletes.id", ondelete="CASCADE"), index=True)

    athlete: Mapped[Athlete] = relationship(lazy="joined")


class Attendance(IdMixin, TenantMixin, Base):
    __tablename__ = "attendance"
    __table_args__ = (UniqueConstraint("session_id", "athlete_id"),)

    # session_id NULL = свободное посещение (например, тренажёрный зал по QR)
    session_id: Mapped[int | None] = mapped_column(ForeignKey("training_sessions.id", ondelete="CASCADE"), index=True)
    athlete_id: Mapped[int] = mapped_column(ForeignKey("athletes.id", ondelete="CASCADE"), index=True)
    subscription_id: Mapped[int | None] = mapped_column(ForeignKey("subscriptions.id", ondelete="SET NULL"))
    status: Mapped[AttendanceStatus] = mapped_column(enum_col(AttendanceStatus))
    method: Mapped[CheckInMethod] = mapped_column(enum_col(CheckInMethod), default=CheckInMethod.manual)
    checked_at: Mapped[datetime] = mapped_column(DateTime, default=now_local, index=True)
    marked_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    note: Mapped[str | None] = mapped_column(String(300))

    athlete: Mapped[Athlete] = relationship(lazy="joined")
