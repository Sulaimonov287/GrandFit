from sqlalchemy import Boolean, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, JSONType
from app.core.enums import SportType
from app.models.base import IdMixin, TenantMixin, TimestampMixin, enum_col


class Branch(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "branches"

    name: Mapped[str] = mapped_column(String(160))
    address: Mapped[str | None] = mapped_column(String(300))
    phone: Mapped[str | None] = mapped_column(String(40))
    # {"mon": "08:00-22:00", ..., "sun": null}
    opening_hours: Mapped[dict] = mapped_column(JSONType, default=dict)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class SportDirection(IdMixin, TenantMixin, TimestampMixin, Base):
    """Направление спорта внутри клуба (Бокс, Футбол, Плавание...)."""

    __tablename__ = "sport_directions"

    name: Mapped[str] = mapped_column(String(120))
    sport_type: Mapped[SportType] = mapped_column(enum_col(SportType), default=SportType.other)
    color: Mapped[str] = mapped_column(String(16), default="#6366f1")
    description: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Hall(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "halls"

    branch_id: Mapped[int] = mapped_column(ForeignKey("branches.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    capacity: Mapped[int] = mapped_column(default=20)
    equipment: Mapped[list] = mapped_column(JSONType, default=list)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
