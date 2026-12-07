from datetime import date

from sqlalchemy import Date, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, JSONType
from app.core.enums import SportType
from app.models.base import IdMixin, TimestampMixin, enum_col


class MetricTemplate(IdMixin, TimestampMixin, Base):
    """
    Шаблон показателей для вида спорта (Dynamic Sports Metrics).

    club_id = NULL  -> глобальный пресет платформы (доступен всем клубам)
    club_id = N     -> кастомный шаблон клуба/тренера

    metrics: [{"key": "wins", "label": "Победы", "type": "number", "unit": null, "higher_is_better": true}, ...]
    """

    __tablename__ = "metric_templates"

    club_id: Mapped[int | None] = mapped_column(ForeignKey("clubs.id", ondelete="CASCADE"), index=True)
    direction_id: Mapped[int | None] = mapped_column(ForeignKey("sport_directions.id", ondelete="SET NULL"))
    sport_type: Mapped[SportType] = mapped_column(enum_col(SportType), default=SportType.other)
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str | None] = mapped_column(Text)
    metrics: Mapped[list] = mapped_column(JSONType, default=list)


class StatRecord(IdMixin, TimestampMixin, Base):
    """Запись статистики: values хранятся в JSONB по ключам метрик шаблона."""

    __tablename__ = "stat_records"

    club_id: Mapped[int] = mapped_column(ForeignKey("clubs.id", ondelete="CASCADE"), index=True)
    athlete_id: Mapped[int] = mapped_column(ForeignKey("athletes.id", ondelete="CASCADE"), index=True)
    template_id: Mapped[int] = mapped_column(ForeignKey("metric_templates.id", ondelete="CASCADE"), index=True)
    session_id: Mapped[int | None] = mapped_column(ForeignKey("training_sessions.id", ondelete="SET NULL"))
    recorded_on: Mapped[date] = mapped_column(Date, default=date.today, index=True)
    values: Mapped[dict] = mapped_column(JSONType, default=dict)
    note: Mapped[str | None] = mapped_column(String(300))
    recorded_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    template: Mapped[MetricTemplate] = relationship(lazy="joined")
