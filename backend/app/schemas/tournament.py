from datetime import date, datetime

from pydantic import Field

from app.core.enums import TournamentFormat, TournamentStatus
from app.schemas.common import Schema, partial_model


class TournamentCreate(Schema):
    name: str = Field(min_length=2, max_length=160)
    format: TournamentFormat
    direction_id: int | None = None
    start_date: date | None = None
    location: str | None = None
    description: str | None = None
    points_win: int = 3
    points_draw: int = 1


TournamentUpdate = partial_model(TournamentCreate)


class ParticipantIn(Schema):
    name: str | None = None
    athlete_id: int | None = None
    group_id: int | None = None
    seed: int = 0


class ParticipantRead(Schema):
    id: int
    name: str
    athlete_id: int | None = None
    group_id: int | None = None
    seed: int


class MatchRead(Schema):
    id: int
    round: int
    position: int
    p1_id: int | None = None
    p2_id: int | None = None
    score1: int | None = None
    score2: int | None = None
    winner_id: int | None = None
    is_bye: bool
    referee: str | None = None
    scheduled_at: datetime | None = None


class MatchResultIn(Schema):
    score1: int = Field(ge=0)
    score2: int = Field(ge=0)
    winner_id: int | None = None  # обязательно при ничьей в плей-офф (например, по пенальти)
    referee: str | None = None
    scheduled_at: datetime | None = None


class TournamentRead(TournamentCreate):
    id: int
    status: TournamentStatus
    participants_count: int = 0
    created_at: datetime


class TournamentDetail(TournamentRead):
    participants: list[ParticipantRead] = []
    matches: list[MatchRead] = []


class StandingRow(Schema):
    participant: ParticipantRead
    played: int = 0
    wins: int = 0
    draws: int = 0
    losses: int = 0
    scored: int = 0
    conceded: int = 0
    points: int = 0
