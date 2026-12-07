from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.core.enums import TournamentFormat, TournamentStatus
from app.models.base import IdMixin, TenantMixin, TimestampMixin, enum_col


class Tournament(IdMixin, TenantMixin, TimestampMixin, Base):
    __tablename__ = "tournaments"

    direction_id: Mapped[int | None] = mapped_column(ForeignKey("sport_directions.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(160))
    format: Mapped[TournamentFormat] = mapped_column(enum_col(TournamentFormat))
    status: Mapped[TournamentStatus] = mapped_column(enum_col(TournamentStatus), default=TournamentStatus.draft)
    start_date: Mapped[date | None] = mapped_column(Date)
    location: Mapped[str | None] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    points_win: Mapped[int] = mapped_column(default=3)
    points_draw: Mapped[int] = mapped_column(default=1)

    participants: Mapped[list["TournamentParticipant"]] = relationship(
        cascade="all, delete-orphan", lazy="selectin", order_by=lambda: TournamentParticipant.seed
    )
    matches: Mapped[list["Match"]] = relationship(
        cascade="all, delete-orphan", lazy="selectin", order_by=lambda: [Match.round, Match.position]
    )


class TournamentParticipant(IdMixin, Base):
    __tablename__ = "tournament_participants"

    tournament_id: Mapped[int] = mapped_column(ForeignKey("tournaments.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(160))  # спортсмен или команда
    athlete_id: Mapped[int | None] = mapped_column(ForeignKey("athletes.id", ondelete="SET NULL"))
    group_id: Mapped[int | None] = mapped_column(ForeignKey("groups.id", ondelete="SET NULL"))
    seed: Mapped[int] = mapped_column(default=0)


class Match(IdMixin, Base):
    __tablename__ = "matches"

    tournament_id: Mapped[int] = mapped_column(ForeignKey("tournaments.id", ondelete="CASCADE"), index=True)
    round: Mapped[int] = mapped_column(default=1)
    position: Mapped[int] = mapped_column(default=0)
    p1_id: Mapped[int | None] = mapped_column(ForeignKey("tournament_participants.id", ondelete="SET NULL"))
    p2_id: Mapped[int | None] = mapped_column(ForeignKey("tournament_participants.id", ondelete="SET NULL"))
    score1: Mapped[int | None] = mapped_column()
    score2: Mapped[int | None] = mapped_column()
    winner_id: Mapped[int | None] = mapped_column(ForeignKey("tournament_participants.id", ondelete="SET NULL"))
    is_bye: Mapped[bool] = mapped_column(default=False)
    referee: Mapped[str | None] = mapped_column(String(160))
    scheduled_at: Mapped[datetime | None] = mapped_column(DateTime)
