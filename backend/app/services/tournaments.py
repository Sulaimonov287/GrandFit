"""Tournament brackets: single elimination (play-off) and round robin."""

import math

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.enums import TournamentFormat, TournamentStatus
from app.models import Match, Tournament, TournamentParticipant


def _seed_order(size: int) -> list[int]:
    """Standard bracket seeding: 1 vs 8, 4 vs 5, 2 vs 7, 3 vs 6 ... (top seeds meet last)."""
    order = [1, 2]
    while len(order) < size:
        n = len(order) * 2
        order = [x for s in order for x in (s, n + 1 - s)]
    return order


def _ordered_participants(t: Tournament) -> list[TournamentParticipant]:
    # seeded first (1, 2, 3...), then unseeded in the order they were added
    return sorted(t.participants, key=lambda p: (p.seed <= 0, p.seed if p.seed > 0 else 0, p.id))


def generate(db: Session, t: Tournament) -> None:
    if len(t.participants) < 2:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Нужно минимум 2 участника")
    if any(m.score1 is not None for m in t.matches):
        raise HTTPException(status.HTTP_409_CONFLICT, "Сетка уже содержит результаты")
    t.matches.clear()
    db.flush()
    if t.format == TournamentFormat.single_elimination:
        _generate_elimination(t)
    else:
        _generate_round_robin(t)
    t.status = TournamentStatus.in_progress


def _generate_elimination(t: Tournament) -> None:
    players = _ordered_participants(t)
    size = 2 ** math.ceil(math.log2(len(players)))
    rounds = int(math.log2(size))
    slots = [players[s - 1] if s <= len(players) else None for s in _seed_order(size)]

    grid: dict[tuple[int, int], Match] = {}
    for r in range(1, rounds + 1):
        for pos in range(size // (2**r)):
            m = Match(round=r, position=pos)
            t.matches.append(m)
            grid[(r, pos)] = m

    for pos in range(size // 2):
        m = grid[(1, pos)]
        a, b = slots[2 * pos], slots[2 * pos + 1]
        m.p1_id, m.p2_id = (a.id if a else None), (b.id if b else None)
        if (a is None) != (b is None):  # bye -> auto-advance
            m.is_bye = True
            m.winner_id = m.p1_id or m.p2_id
            _advance(grid, m)


def _advance(grid: dict[tuple[int, int], Match], m: Match) -> None:
    nxt = grid.get((m.round + 1, m.position // 2))
    if nxt is None:
        return
    if m.position % 2 == 0:
        nxt.p1_id = m.winner_id
    else:
        nxt.p2_id = m.winner_id


def _generate_round_robin(t: Tournament) -> None:
    """Circle method: every participant meets every other one exactly once."""
    ids: list[int | None] = [p.id for p in _ordered_participants(t)]
    if len(ids) % 2:
        ids.append(None)
    n = len(ids)
    for r in range(n - 1):
        pos = 0
        for i in range(n // 2):
            a, b = ids[i], ids[n - 1 - i]
            if a is not None and b is not None:
                t.matches.append(Match(round=r + 1, position=pos, p1_id=a, p2_id=b))
                pos += 1
        ids = [ids[0], ids[-1], *ids[1:-1]]


def set_result(t: Tournament, match: Match, score1: int, score2: int, winner_id: int | None) -> None:
    if match.p1_id is None or match.p2_id is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Участники матча ещё не определены")
    if winner_id is not None and winner_id not in (match.p1_id, match.p2_id):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Победитель должен быть участником матча")

    if score1 != score2:
        winner_id = match.p1_id if score1 > score2 else match.p2_id
    elif t.format == TournamentFormat.single_elimination and winner_id is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "В плей-офф при ничьей укажите победителя")

    if t.format == TournamentFormat.single_elimination:
        grid = {(m.round, m.position): m for m in t.matches}
        nxt = grid.get((match.round + 1, match.position // 2))
        if nxt is not None and nxt.score1 is not None and match.winner_id != winner_id:
            raise HTTPException(status.HTTP_409_CONFLICT, "Следующий матч уже сыгран — изменить победителя нельзя")
        match.score1, match.score2, match.winner_id = score1, score2, winner_id
        _advance(grid, match)
        final = max(t.matches, key=lambda m: m.round)
        t.status = TournamentStatus.finished if final.winner_id else TournamentStatus.in_progress
    else:
        match.score1, match.score2, match.winner_id = score1, score2, winner_id
        done = all(m.score1 is not None for m in t.matches)
        t.status = TournamentStatus.finished if done else TournamentStatus.in_progress


def standings(t: Tournament) -> list[dict]:
    table = {
        p.id: {"participant": p, "played": 0, "wins": 0, "draws": 0, "losses": 0, "scored": 0, "conceded": 0}
        for p in t.participants
    }
    for m in t.matches:
        if m.score1 is None or m.is_bye or m.p1_id not in table or m.p2_id not in table:
            continue
        a, b = table[m.p1_id], table[m.p2_id]
        a["played"] += 1
        b["played"] += 1
        a["scored"] += m.score1
        a["conceded"] += m.score2
        b["scored"] += m.score2
        b["conceded"] += m.score1
        if m.winner_id == m.p1_id:
            a["wins"] += 1
            b["losses"] += 1
        elif m.winner_id == m.p2_id:
            b["wins"] += 1
            a["losses"] += 1
        else:
            a["draws"] += 1
            b["draws"] += 1
    for row in table.values():
        row["points"] = row["wins"] * t.points_win + row["draws"] * t.points_draw
    return sorted(
        table.values(), key=lambda r: (-r["points"], -(r["scored"] - r["conceded"]), -r["scored"], r["participant"].name)
    )
