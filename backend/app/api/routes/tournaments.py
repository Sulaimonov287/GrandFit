from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import select

from app.api.deps import DB, MemberCtx, StaffCtx, get_owned
from app.core.enums import TournamentStatus
from app.models import Athlete, Group, Match, SportDirection, Tournament, TournamentParticipant
from app.schemas.tournament import (
    MatchRead,
    MatchResultIn,
    ParticipantIn,
    ParticipantRead,
    StandingRow,
    TournamentCreate,
    TournamentDetail,
    TournamentRead,
    TournamentUpdate,
)
from app.services import tournaments as svc

router = APIRouter(prefix="/tournaments", tags=["Tournaments"])


def _read(t: Tournament) -> TournamentRead:
    return TournamentRead.model_validate(t).model_copy(update={"participants_count": len(t.participants)})


def _detail(t: Tournament) -> TournamentDetail:
    return TournamentDetail.model_validate(t).model_copy(update={"participants_count": len(t.participants)})


@router.get("", response_model=list[TournamentRead])
def list_tournaments(ctx: MemberCtx, db: DB, status_: TournamentStatus | None = Query(None, alias="status")):
    stmt = select(Tournament).where(Tournament.club_id == ctx.club_id)
    if status_:
        stmt = stmt.where(Tournament.status == status_)
    return [_read(t) for t in db.scalars(stmt.order_by(Tournament.created_at.desc()))]


@router.post("", response_model=TournamentDetail, status_code=201)
def create_tournament(payload: TournamentCreate, ctx: StaffCtx, db: DB):
    if payload.direction_id:
        get_owned(db, SportDirection, payload.direction_id, ctx.club_id, "Направление")
    t = Tournament(**payload.model_dump(), club_id=ctx.club_id)
    db.add(t)
    db.commit()
    db.refresh(t)
    return _detail(t)


@router.get("/{tournament_id}", response_model=TournamentDetail)
def get_tournament(tournament_id: int, ctx: MemberCtx, db: DB):
    return _detail(get_owned(db, Tournament, tournament_id, ctx.club_id, "Турнир"))


@router.patch("/{tournament_id}", response_model=TournamentDetail)
def update_tournament(tournament_id: int, payload: TournamentUpdate, ctx: StaffCtx, db: DB):
    t = get_owned(db, Tournament, tournament_id, ctx.club_id, "Турнир")
    data = payload.model_dump(exclude_unset=True)
    if "format" in data and t.matches:
        raise HTTPException(status.HTTP_409_CONFLICT, "Формат нельзя менять после генерации сетки")
    for key, value in data.items():
        setattr(t, key, value)
    db.commit()
    return _detail(t)


@router.delete("/{tournament_id}", status_code=204)
def delete_tournament(tournament_id: int, ctx: StaffCtx, db: DB):
    db.delete(get_owned(db, Tournament, tournament_id, ctx.club_id, "Турнир"))
    db.commit()


@router.post("/{tournament_id}/participants", response_model=ParticipantRead, status_code=201)
def add_participant(tournament_id: int, payload: ParticipantIn, ctx: StaffCtx, db: DB):
    t = get_owned(db, Tournament, tournament_id, ctx.club_id, "Турнир")
    if t.status != TournamentStatus.draft:
        raise HTTPException(status.HTTP_409_CONFLICT, "Турнир уже начат — участников менять нельзя")
    name = payload.name
    if payload.athlete_id:
        athlete = get_owned(db, Athlete, payload.athlete_id, ctx.club_id, "Спортсмен")
        name = name or athlete.full_name
        if any(p.athlete_id == athlete.id for p in t.participants):
            raise HTTPException(status.HTTP_409_CONFLICT, "Спортсмен уже участвует")
    if payload.group_id:
        group = get_owned(db, Group, payload.group_id, ctx.club_id, "Команда")
        name = name or group.name
    if not name:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Укажите имя, спортсмена или команду")
    p = TournamentParticipant(
        tournament_id=t.id, name=name, athlete_id=payload.athlete_id, group_id=payload.group_id, seed=payload.seed
    )
    t.participants.append(p)
    db.commit()
    db.refresh(p)
    return p


@router.delete("/{tournament_id}/participants/{participant_id}", status_code=204)
def remove_participant(tournament_id: int, participant_id: int, ctx: StaffCtx, db: DB):
    t = get_owned(db, Tournament, tournament_id, ctx.club_id, "Турнир")
    if t.status != TournamentStatus.draft:
        raise HTTPException(status.HTTP_409_CONFLICT, "Турнир уже начат")
    t.participants = [p for p in t.participants if p.id != participant_id]
    db.commit()


@router.post("/{tournament_id}/generate", response_model=TournamentDetail, summary="Сгенерировать сетку")
def generate_bracket(tournament_id: int, ctx: StaffCtx, db: DB):
    t = get_owned(db, Tournament, tournament_id, ctx.club_id, "Турнир")
    svc.generate(db, t)
    db.commit()
    db.refresh(t)
    return _detail(t)


@router.post("/{tournament_id}/reset", response_model=TournamentDetail, summary="Сбросить сетку")
def reset_bracket(tournament_id: int, ctx: StaffCtx, db: DB):
    t = get_owned(db, Tournament, tournament_id, ctx.club_id, "Турнир")
    t.matches.clear()
    t.status = TournamentStatus.draft
    db.commit()
    db.refresh(t)
    return _detail(t)


@router.put("/{tournament_id}/matches/{match_id}", response_model=MatchRead, summary="Внести результат матча")
def set_match_result(tournament_id: int, match_id: int, payload: MatchResultIn, ctx: StaffCtx, db: DB):
    t = get_owned(db, Tournament, tournament_id, ctx.club_id, "Турнир")
    match = db.get(Match, match_id)
    if match is None or match.tournament_id != t.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Матч не найден")
    if payload.referee is not None:
        match.referee = payload.referee
    if payload.scheduled_at is not None:
        match.scheduled_at = payload.scheduled_at
    svc.set_result(t, match, payload.score1, payload.score2, payload.winner_id)
    db.commit()
    return match


@router.get("/{tournament_id}/standings", response_model=list[StandingRow], summary="Турнирная таблица")
def standings(tournament_id: int, ctx: MemberCtx, db: DB):
    t = get_owned(db, Tournament, tournament_id, ctx.club_id, "Турнир")
    return [
        StandingRow(**{**row, "participant": ParticipantRead.model_validate(row["participant"])})
        for row in svc.standings(t)
    ]
