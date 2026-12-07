from sqlalchemy import Boolean, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, JSONType
from app.models.base import IdMixin, TenantMixin, TimestampMixin


class Notification(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "notifications"

    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    athlete_id: Mapped[int | None] = mapped_column(ForeignKey("athletes.id", ondelete="CASCADE"))
    kind: Mapped[str] = mapped_column(String(40), default="info")  # subscription_expiring, absence, ...
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str | None] = mapped_column(Text)
    channels: Mapped[list] = mapped_column(JSONType, default=list)  # ["in_app", "telegram", ...]
    is_read: Mapped[bool] = mapped_column(Boolean, default=False)
