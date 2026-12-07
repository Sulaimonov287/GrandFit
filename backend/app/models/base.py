from datetime import datetime
from enum import StrEnum

from sqlalchemy import DateTime, Enum, ForeignKey, Integer
from sqlalchemy.orm import Mapped, declared_attr, mapped_column


def now_local() -> datetime:
    """Naive wall-clock time of the club. Schedule times are stored in the club's local time.
    (Multi-timezone support: store Club.timezone and convert at the API boundary.)"""
    return datetime.now()


def enum_col(enum_cls: type[StrEnum]) -> Enum:
    """Portable enum column stored as VARCHAR (no native DB enum => easy migrations)."""
    return Enum(enum_cls, native_enum=False, length=32, validate_strings=True)


class IdMixin:
    id: Mapped[int] = mapped_column(Integer, primary_key=True)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now_local, nullable=False)


class TenantMixin:
    """Every tenant-owned row carries club_id. All queries MUST be filtered by it."""

    @declared_attr
    def club_id(cls) -> Mapped[int]:  # noqa: N805
        return mapped_column(ForeignKey("clubs.id", ondelete="CASCADE"), index=True, nullable=False)
