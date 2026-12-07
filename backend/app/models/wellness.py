"""Athlete self-management: training programs, nutrition plans, personal day planner, daily wellness log."""

from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, JSONType
from app.core.enums import PersonalEventCategory
from app.models.base import IdMixin, TenantMixin, TimestampMixin, enum_col
from app.models.user import User


class TrainingPlan(IdMixin, TenantMixin, TimestampMixin, Base):
    """
    Программа тренировок спортсмена.

    days: [{"weekday": 0, "title": "Техника + ОФП",
            "exercises": [{"name": "Бой с тенью", "sets": 3, "reps": "3 мин", "weight": null,
                           "rest_sec": 60, "notes": "..."}]}]
    """

    __tablename__ = "training_plans"

    athlete_id: Mapped[int] = mapped_column(ForeignKey("athletes.id", ondelete="CASCADE"), index=True)
    author_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    title: Mapped[str] = mapped_column(String(160))
    goal: Mapped[str | None] = mapped_column(String(300))
    level: Mapped[str | None] = mapped_column(String(40))
    start_date: Mapped[date | None] = mapped_column(Date)
    end_date: Mapped[date | None] = mapped_column(Date)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    notes: Mapped[str | None] = mapped_column(Text)
    days: Mapped[list] = mapped_column(JSONType, default=list)

    author: Mapped[User | None] = relationship(lazy="joined")


class NutritionPlan(IdMixin, TenantMixin, TimestampMixin, Base):
    """
    Рацион питания.

    meals: [{"name": "Завтрак", "time": "08:00",
             "items": [{"food": "Овсянка", "grams": 80, "kcal": 300, "protein": 10, "fat": 6, "carbs": 52}]}]
    """

    __tablename__ = "nutrition_plans"

    athlete_id: Mapped[int] = mapped_column(ForeignKey("athletes.id", ondelete="CASCADE"), index=True)
    author_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    title: Mapped[str] = mapped_column(String(160))
    goal: Mapped[str | None] = mapped_column(String(300))
    calories: Mapped[int | None] = mapped_column()
    protein: Mapped[int | None] = mapped_column()
    fat: Mapped[int | None] = mapped_column()
    carbs: Mapped[int | None] = mapped_column()
    water_ml: Mapped[int | None] = mapped_column()
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    notes: Mapped[str | None] = mapped_column(Text)
    meals: Mapped[list] = mapped_column(JSONType, default=list)

    author: Mapped[User | None] = relationship(lazy="joined")


class PersonalEvent(IdMixin, TenantMixin, TimestampMixin, Base):
    """Личное дело в планере спортсмена (учёба, сон, восстановление, своя тренировка...)."""

    __tablename__ = "personal_events"

    athlete_id: Mapped[int] = mapped_column(ForeignKey("athletes.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(160))
    category: Mapped[PersonalEventCategory] = mapped_column(
        enum_col(PersonalEventCategory), default=PersonalEventCategory.other
    )
    start_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    end_at: Mapped[datetime] = mapped_column(DateTime)
    done: Mapped[bool] = mapped_column(Boolean, default=False)
    note: Mapped[str | None] = mapped_column(String(500))


class DailyLog(IdMixin, TenantMixin, Base):
    """Дневник самочувствия + отметки выполненного за день (упражнения, приёмы пищи)."""

    __tablename__ = "daily_logs"
    __table_args__ = (UniqueConstraint("athlete_id", "log_date"),)

    athlete_id: Mapped[int] = mapped_column(ForeignKey("athletes.id", ondelete="CASCADE"), index=True)
    log_date: Mapped[date] = mapped_column(Date, index=True)
    water_ml: Mapped[int] = mapped_column(default=0)
    sleep_hours: Mapped[float | None] = mapped_column(Float)
    mood: Mapped[int | None] = mapped_column()  # 1..5
    weight: Mapped[float | None] = mapped_column(Float)
    note: Mapped[str | None] = mapped_column(Text)
    # keys of completed items: "w:<plan_id>:<exercise_idx>", "m:<plan_id>:<meal_idx>"
    completed: Mapped[list] = mapped_column(JSONType, default=list)
