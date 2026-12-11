"""Public pages (no auth, view only): club directory, coaches, club page, schedule; plus the trial sign-up form."""

from datetime import date, datetime, timedelta

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from app.api.deps import DB
from app.core.enums import AthleteStatus, ClubStatus, LeadStatus, SessionStatus
from app.models import Athlete, Branch, Club, Coach, Lead, SportDirection, Tariff, TrainingSession
from app.schemas.billing import PublicTrialIn, TariffRead
from app.schemas.club import BranchRead, DirectionRead
from app.services.home import HOME_CLUB_SLUG, NOT_HOME

router = APIRouter(prefix="/public", tags=["Public"])


def _club(db: DB, slug: str) -> Club:
    club = db.scalar(select(Club).where(Club.slug == slug))
    if club is None or club.status not in (ClubStatus.active, ClubStatus.trial) or club.slug == HOME_CLUB_SLUG:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Клуб не найден")
    return club


@router.get("/clubs/{slug}")
def club_page(slug: str, db: DB):
    club = _club(db, slug)
    return {
        "club": {
            "name": club.name,
            "slug": club.slug,
            "logo_url": club.logo_url,
            "description": club.description,
            "phone": club.phone,
            "email": club.email,
            "website": club.website,
            "currency": club.currency,
        },
        "branches": [
            BranchRead.model_validate(b)
            for b in db.scalars(select(Branch).where(Branch.club_id == club.id, Branch.is_active.is_(True)))
        ],
        "directions": [
            DirectionRead.model_validate(d)
            for d in db.scalars(
                select(SportDirection).where(SportDirection.club_id == club.id, SportDirection.is_active.is_(True))
            )
        ],
        "tariffs": [
            TariffRead.model_validate(t)
            for t in db.scalars(
                select(Tariff).where(Tariff.club_id == club.id, Tariff.is_active.is_(True)).order_by(Tariff.price)
            )
        ],
        "coaches": [
            {"id": c.id, "full_name": c.full_name, "specialization": c.specialization, "photo_url": c.photo_url,
             "experience_years": c.experience_years}
            for c in db.scalars(select(Coach).where(Coach.club_id == club.id, Coach.is_active.is_(True)))
        ],
    }


@router.get("/clubs/{slug}/schedule")
def club_schedule(slug: str, db: DB, days: int = 7):
    club = _club(db, slug)
    start = datetime.combine(date.today(), datetime.min.time())
    sessions = db.scalars(
        select(TrainingSession)
        .where(
            TrainingSession.club_id == club.id,
            TrainingSession.is_public.is_(True),
            TrainingSession.status == SessionStatus.scheduled,
            TrainingSession.start_at >= start,
            TrainingSession.start_at < start + timedelta(days=min(days, 14)),
        )
        .order_by(TrainingSession.start_at)
    ).all()
    return [
        {"id": s.id, "title": s.title, "start_at": s.start_at, "end_at": s.end_at, "direction_id": s.direction_id}
        for s in sessions
    ]


@router.post("/clubs/{slug}/trial", status_code=201, summary="Заявка на пробную тренировку")
def request_trial(slug: str, payload: PublicTrialIn, db: DB):
    club = _club(db, slug)
    if payload.direction_id:
        direction = db.get(SportDirection, payload.direction_id)
        if direction is None or direction.club_id != club.id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Направление не найдено")
    db.add(
        Lead(
            club_id=club.id,
            full_name=payload.full_name,
            phone=payload.phone,
            direction_id=payload.direction_id,
            note=payload.note,
            source="Сайт клуба",
            status=LeadStatus.new,
        )
    )
    db.commit()
    return {"detail": "Заявка отправлена! Мы свяжемся с вами в ближайшее время."}


# ---------------------------------------------------------------- landing showcase
@router.get("/showcase", summary="Живые данные для главной страницы платформы")
def showcase(db: DB):
    from sqlalchemy import func

    from app.core.enums import COUNTED_ATTENDANCE, AthleteStatus
    from app.models import Athlete, Attendance, Booking, Group, GroupMember, SaasPlan

    live = [ClubStatus.active, ClubStatus.trial]
    club_ids = select(Club.id).where(Club.status.in_(live), NOT_HOME)
    now = datetime.now()
    week_start = datetime.combine(date.today() - timedelta(days=date.today().weekday()), datetime.min.time())

    stats = {
        "clubs": db.scalar(select(func.count(Club.id)).where(Club.status.in_(live), NOT_HOME)) or 0,
        "athletes": db.scalar(select(func.count(Athlete.id)).where(Athlete.club_id.in_(club_ids), Athlete.status == AthleteStatus.active)) or 0,
        "coaches": db.scalar(select(func.count(Coach.id)).where(Coach.club_id.in_(club_ids), Coach.is_active.is_(True))) or 0,
        "sessions_week": db.scalar(
            select(func.count(TrainingSession.id)).where(
                TrainingSession.club_id.in_(club_ids),
                TrainingSession.status != SessionStatus.cancelled,
                TrainingSession.start_at >= week_start,
                TrainingSession.start_at < week_start + timedelta(days=7),
            )
        ) or 0,
        "visits_month": db.scalar(
            select(func.count(Attendance.id)).where(
                Attendance.club_id.in_(club_ids),
                Attendance.status.in_(list(COUNTED_ATTENDANCE)),
                Attendance.checked_at >= now - timedelta(days=30),
            )
        ) or 0,
    }

    # disciplines across clubs (merged by name)
    disciplines: dict[str, dict] = {}
    for d in db.scalars(select(SportDirection).where(SportDirection.club_id.in_(club_ids), SportDirection.is_active.is_(True))):
        item = disciplines.setdefault(d.name, {"name": d.name, "sport_type": d.sport_type, "color": d.color, "description": d.description, "sessions_week": 0, "athletes": 0})
        item["sessions_week"] += db.scalar(
            select(func.count(TrainingSession.id)).where(
                TrainingSession.direction_id == d.id,
                TrainingSession.status != SessionStatus.cancelled,
                TrainingSession.start_at >= week_start,
                TrainingSession.start_at < week_start + timedelta(days=7),
            )
        ) or 0


        item["athletes"] += db.scalar(
            select(func.count(func.distinct(GroupMember.athlete_id))).join(Group).where(Group.direction_id == d.id)
        ) or 0

    # open sessions from now until end of tomorrow
    upcoming = db.scalars(
        select(TrainingSession)
        .where(
            TrainingSession.club_id.in_(club_ids),
            TrainingSession.is_public.is_(True),
            TrainingSession.status == SessionStatus.scheduled,
            TrainingSession.start_at >= now,
            TrainingSession.start_at < datetime.combine(date.today() + timedelta(days=2), datetime.min.time()),
        )
        .order_by(TrainingSession.start_at)
        .limit(8)
    ).all()
    clubs = {c.id: c for c in db.scalars(select(Club).where(Club.id.in_({s.club_id for s in upcoming})))}
    dirs = {d.id: d for d in db.scalars(select(SportDirection).where(SportDirection.id.in_({s.direction_id for s in upcoming if s.direction_id})))}
    coaches = {c.id: c.full_name for c in db.scalars(select(Coach).where(Coach.id.in_({s.coach_id for s in upcoming if s.coach_id})))}
    slots = []
    for s in upcoming:
        taken = (db.scalar(select(func.count(Booking.id)).where(Booking.session_id == s.id)) or 0) + (
            db.scalar(select(func.count(GroupMember.id)).where(GroupMember.group_id == s.group_id)) or 0 if s.group_id else 0
        )
        d = dirs.get(s.direction_id)
        slots.append({
            "id": s.id,
            "title": s.title,
            "start_at": s.start_at,
            "end_at": s.end_at,
            "club": clubs[s.club_id].name,
            "club_slug": clubs[s.club_id].slug,
            "direction": d.name if d else None,
            "color": d.color if d else "#e8c468",
            "coach": coaches.get(s.coach_id),
            "capacity": s.capacity,
            "spots_left": max(0, (s.capacity or 0) - taken) if s.capacity else None,
        })

    # most consistent athletes (last 30 days) — public display shows first name + initial only
    top_rows = db.execute(
        select(Attendance.athlete_id, func.count(Attendance.id).label("visits"))
        .where(
            Attendance.club_id.in_(club_ids),
            Attendance.status.in_(list(COUNTED_ATTENDANCE)),
            Attendance.checked_at >= now - timedelta(days=30),
        )
        .group_by(Attendance.athlete_id)
        .order_by(func.count(Attendance.id).desc())
        .limit(4)
    ).all()
    athletes = {a.id: a for a in db.scalars(select(Athlete).where(Athlete.id.in_([r[0] for r in top_rows])))}
    top = []
    for rank, (aid, visits) in enumerate(top_rows, start=1):
        a = athletes[aid]
        parts = a.full_name.split()
        public_name = f"{parts[1]} {parts[0][0]}." if len(parts) > 1 else parts[0]
        group = db.scalar(
            select(SportDirection.name).join(Group, Group.direction_id == SportDirection.id).join(GroupMember, GroupMember.group_id == Group.id).where(GroupMember.athlete_id == aid)
        )
        top.append({"rank": rank, "name": public_name, "initial": public_name[0], "visits": visits, "discipline": group})

    plans = [
        {"name": p.name, "price_month": float(p.price_month), "max_athletes": p.max_athletes, "max_branches": p.max_branches, "features": p.features}
        for p in db.scalars(select(SaasPlan).where(SaasPlan.is_active.is_(True)).order_by(SaasPlan.price_month))
    ]
    featured = db.scalar(select(Club.slug).where(Club.status == ClubStatus.active, NOT_HOME).order_by(Club.created_at))
    return {"stats": stats, "disciplines": list(disciplines.values()), "slots": slots, "top_athletes": top, "plans": plans, "featured_club": featured}


# ---------------------------------------------------------------- directories (view only, no auth)
LISTED = (ClubStatus.active, ClubStatus.trial)


@router.get("/clubs", summary="Каталог клубов платформы")
def clubs_directory(db: DB, q: str | None = None, direction: str | None = None):
    stmt = select(Club).where(Club.status.in_(LISTED), NOT_HOME)
    if q:
        stmt = stmt.where(Club.name.ilike(f"%{q.strip()}%") | Club.description.ilike(f"%{q.strip()}%"))
    clubs = db.scalars(stmt.order_by(Club.name)).all()
    ids = [c.id for c in clubs]
    if not ids:
        return []
    dirs: dict[int, list] = {}
    for d in db.scalars(select(SportDirection).where(SportDirection.club_id.in_(ids), SportDirection.is_active.is_(True))):
        dirs.setdefault(d.club_id, []).append({"name": d.name, "color": d.color})
    addresses: dict[int, list] = {}
    for b in db.scalars(select(Branch).where(Branch.club_id.in_(ids), Branch.is_active.is_(True))):
        if b.address:
            addresses.setdefault(b.club_id, []).append(b.address)
    coaches = dict(db.execute(select(Coach.club_id, func.count(Coach.id)).where(Coach.club_id.in_(ids), Coach.is_active.is_(True)).group_by(Coach.club_id)).all())
    athletes = dict(db.execute(select(Athlete.club_id, func.count(Athlete.id)).where(Athlete.club_id.in_(ids), Athlete.status == AthleteStatus.active).group_by(Athlete.club_id)).all())
    price_from = dict(db.execute(select(Tariff.club_id, func.min(Tariff.price)).where(Tariff.club_id.in_(ids), Tariff.is_active.is_(True), Tariff.price > 0).group_by(Tariff.club_id)).all())
    out = [
        {
            "name": c.name,
            "slug": c.slug,
            "logo_url": c.logo_url,
            "description": c.description,
            "currency": c.currency,
            "directions": dirs.get(c.id, []),
            "addresses": addresses.get(c.id, []),
            "coaches_count": coaches.get(c.id, 0),
            "athletes_count": athletes.get(c.id, 0),
            "price_from": float(price_from[c.id]) if c.id in price_from else None,
        }
        for c in clubs
    ]
    if direction:
        out = [c for c in out if any(d["name"].lower() == direction.lower() for d in c["directions"])]
    return out


@router.get("/coaches", summary="Тренеры всех клубов (без личных контактов)")
def coaches_directory(db: DB, q: str | None = None, club: str | None = None, direction: str | None = None):
    stmt = select(Coach, Club).join(Club, Club.id == Coach.club_id).where(Club.status.in_(LISTED), NOT_HOME, Coach.is_active.is_(True))
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(Coach.full_name.ilike(like) | Coach.specialization.ilike(like))
    if club:
        stmt = stmt.where(Club.slug == club)
    out = []
    for coach, c in db.execute(stmt.order_by(Coach.experience_years.desc(), Coach.full_name)).all():
        dirs = [{"name": d.name, "color": d.color} for d in coach.directions if d.is_active]
        if direction and not any(d["name"].lower() == direction.lower() for d in dirs):
            continue
        out.append({
            "id": coach.id,
            "full_name": coach.full_name,
            "photo_url": coach.photo_url,
            "specialization": coach.specialization,
            "experience_years": coach.experience_years,
            "bio": coach.bio,
            "directions": dirs,
            "club": {"name": c.name, "slug": c.slug},
        })
    return out
