"""
Coach onboarding & team building.

1. A coach signs up publicly -> inactive account + CoachApplication(pending); club admins are notified.
2. An admin approves -> account activated, Coach profile and the coach's personal group are created.
3. The coach registers people himself and picks their role: athlete (joins one of HIS groups)
   or parent (linked to children from his groups).
"""

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, select

from app.api.deps import DB, AdminCtx, Ctx, StaffCtx, get_owned
from app.core.enums import ADMIN_ROLES, ApplicationStatus, ClubStatus, Role
from app.core.security import hash_password
from app.models import (
    Athlete,
    Branch,
    Club,
    Coach,
    CoachApplication,
    Group,
    GroupMember,
    SportDirection,
    User,
    parent_links,
)
from app.models.base import now_local
from app.schemas.team import (
    ApproveIn,
    CoachApplicationIn,
    CoachApplicationRead,
    RejectIn,
    TeamMemberIn,
    TeamPerson,
)
from app.schemas.training import GroupRead
from app.services import verification
from app.services.home import NOT_HOME
from app.services.notifications import notify
from app.services.schedule import notify_group_join


router = APIRouter(tags=["Coach onboarding & team"])


def _email_free(db: DB, email: str) -> str:
    email = email.strip().lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Пользователь с таким email уже существует")
    return email


# ---------------------------------------------------------------- public
@router.get("/public/clubs-directory", summary="Клубы, в которые можно подать заявку тренера")
def clubs_directory(db: DB):
    clubs = db.scalars(select(Club).where(Club.status.in_([ClubStatus.active, ClubStatus.trial]), NOT_HOME).order_by(Club.name)).all()
    dirs: dict[int, list] = {}
    for d in db.scalars(select(SportDirection).where(SportDirection.club_id.in_([c.id for c in clubs]), SportDirection.is_active.is_(True))):
        dirs.setdefault(d.club_id, []).append({"id": d.id, "name": d.name, "color": d.color})
    return [{"name": c.name, "slug": c.slug, "directions": dirs.get(c.id, [])} for c in clubs]


@router.post("/public/coach-applications", status_code=201, summary="Заявка тренера в клуб")
def apply_as_coach(payload: CoachApplicationIn, db: DB):
    club = db.scalar(select(Club).where(Club.slug == payload.club_slug, Club.status.in_([ClubStatus.active, ClubStatus.trial]), NOT_HOME))
    if club is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Клуб не найден")
    if payload.direction_id:
        direction = db.get(SportDirection, payload.direction_id)
        if direction is None or direction.club_id != club.id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Направление не найдено в этом клубе")
    email = _email_free(db, payload.email)
    try:
        verified_at = verification.confirm_registration(db, email, payload.email_code)
    except verification.CodeError as exc:
        raise HTTPException(exc.status, str(exc)) from exc
    user = User(
        club_id=club.id,
        email=email,
        email_verified_at=verified_at,
        hashed_password=hash_password(payload.password),
        full_name=payload.full_name,
        phone=payload.phone,
        role=Role.coach,
        is_active=False,  # becomes active only after approval
    )
    db.add(user)
    db.flush()
    application = CoachApplication(
        club_id=club.id,
        user_id=user.id,
        direction_id=payload.direction_id,
        specialization=payload.specialization,
        experience_years=payload.experience_years,
        message=payload.message,
    )
    db.add(application)
    admins = db.scalars(select(User.id).where(User.club_id == club.id, User.role.in_(list(ADMIN_ROLES)), User.is_active.is_(True))).all()
    notify(
        db,
        club_id=club.id,
        user_ids=admins,
        kind="coach_application",
        title="Новая заявка тренера",
        body=f"{payload.full_name}{f' · {payload.specialization}' if payload.specialization else ''} хочет работать в клубе",
    )
    db.commit()
    return {"detail": "Заявка отправлена администратору клуба", "application_id": application.id, "club": club.name}


# ---------------------------------------------------------------- admin review
@router.get("/coach-applications", response_model=list[CoachApplicationRead])
def list_applications(ctx: AdminCtx, db: DB, status_: ApplicationStatus | None = Query(None, alias="status")):
    stmt = select(CoachApplication).where(CoachApplication.club_id == ctx.club_id)
    if status_:
        stmt = stmt.where(CoachApplication.status == status_)
    return db.scalars(stmt.order_by(CoachApplication.status != ApplicationStatus.pending, CoachApplication.created_at.desc())).all()


@router.get("/coach-applications/pending-count")
def pending_count(ctx: AdminCtx, db: DB):
    count = db.scalar(
        select(func.count(CoachApplication.id)).where(
            CoachApplication.club_id == ctx.club_id, CoachApplication.status == ApplicationStatus.pending
        )
    )
    return {"count": count or 0}


def _pending(db: DB, ctx: Ctx, application_id: int) -> CoachApplication:
    app_ = get_owned(db, CoachApplication, application_id, ctx.club_id, "Заявка")
    if app_.status != ApplicationStatus.pending:
        raise HTTPException(status.HTTP_409_CONFLICT, "Заявка уже рассмотрена")
    return app_


@router.post("/coach-applications/{application_id}/approve", response_model=CoachApplicationRead)
def approve(application_id: int, payload: ApproveIn, ctx: AdminCtx, db: DB):
    app_ = _pending(db, ctx, application_id)
    direction_id = payload.direction_id or app_.direction_id
    direction = (
        get_owned(db, SportDirection, direction_id, ctx.club_id, "Направление")
        if direction_id
        else db.scalar(select(SportDirection).where(SportDirection.club_id == ctx.club_id).order_by(SportDirection.id))
    )
    if direction is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Сначала создайте в клубе хотя бы одно направление")
    branch = db.scalar(select(Branch).where(Branch.club_id == ctx.club_id, Branch.is_active.is_(True)).order_by(Branch.id))

    user = app_.user
    user.is_active = True
    coach = Coach(
        club_id=ctx.club_id,
        user_id=user.id,
        full_name=user.full_name,
        phone=user.phone,
        email=user.email,
        specialization=app_.specialization,
        experience_years=app_.experience_years,
    )
    coach.directions = [direction]
    coach.branches = [branch] if branch else []
    db.add(coach)
    db.flush()
    group = Group(
        club_id=ctx.club_id,
        name=payload.group_name or f"Группа · {user.full_name}",
        direction_id=direction.id,
        coach_id=coach.id,
        branch_id=branch.id if branch else None,
        capacity=payload.capacity,
        description="Личная группа тренера",
    )
    db.add(group)
    db.flush()
    app_.status = ApplicationStatus.approved
    app_.reviewed_by_id = ctx.user.id
    app_.reviewed_at = now_local()
    app_.group_id = group.id
    notify(
        db,
        club_id=ctx.club_id,
        user_ids=[user.id],
        kind="coach_approved",
        title="Заявка одобрена — добро пожаловать в команду!",
        body=f"Ваша группа «{group.name}» создана. Регистрируйте спортсменов и родителей в разделе «Моя команда».",
    )
    db.commit()
    db.refresh(app_)
    return app_


@router.post("/coach-applications/{application_id}/reject", response_model=CoachApplicationRead)
def reject(application_id: int, payload: RejectIn, ctx: AdminCtx, db: DB):
    app_ = _pending(db, ctx, application_id)
    app_.status = ApplicationStatus.rejected
    app_.reject_reason = payload.reason
    app_.reviewed_by_id = ctx.user.id
    app_.reviewed_at = now_local()
    db.commit()
    db.refresh(app_)
    return app_


# ---------------------------------------------------------------- coach: my team
def _my_coach(db: DB, ctx: Ctx) -> Coach:
    coach = db.scalar(select(Coach).where(Coach.user_id == ctx.user.id, Coach.club_id == ctx.club_id))
    if coach is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Раздел доступен только тренеру")
    return coach


@router.get("/coach/team", summary="Мои группы и люди, которых я веду")
def my_team(ctx: StaffCtx, db: DB):
    coach = _my_coach(db, ctx)
    groups = db.scalars(select(Group).where(Group.coach_id == coach.id).order_by(Group.name)).all()
    people: list[TeamPerson] = []
    seen_parents: dict[int, TeamPerson] = {}
    athletes: dict[int, tuple[Athlete, list[str]]] = {}
    for g in groups:
        for m in g.members:
            athletes.setdefault(m.athlete_id, (m.athlete, []))[1].append(g.name)
    for athlete, group_names in athletes.values():
        people.append(
            TeamPerson(
                user_id=athlete.user_id,
                athlete_id=athlete.id,
                role="athlete",
                full_name=athlete.full_name,
                email=athlete.email,
                phone=athlete.phone,
                groups=group_names,
                has_account=athlete.user_id is not None,
            )
        )
        for parent in athlete.parents:
            p = seen_parents.get(parent.id)
            if p is None:
                p = TeamPerson(user_id=parent.id, role="parent", full_name=parent.full_name, email=parent.email, phone=parent.phone, has_account=True)
                seen_parents[parent.id] = p
            p.children.append(athlete.full_name)
    people.sort(key=lambda p: p.full_name)
    return {
        "coach": {"id": coach.id, "full_name": coach.full_name},
        "groups": [GroupRead.model_validate(g).model_copy(update={"members_count": len(g.members)}) for g in groups],
        "people": people + sorted(seen_parents.values(), key=lambda p: p.full_name),
    }


@router.post("/coach/team", response_model=TeamPerson, status_code=201, summary="Зарегистрировать спортсмена или родителя")
def register_member(payload: TeamMemberIn, ctx: StaffCtx, db: DB):
    coach = _my_coach(db, ctx)
    email = _email_free(db, payload.email)

    if payload.role == "athlete":
        group = get_owned(db, Group, payload.group_id, ctx.club_id, "Группа")
        if group.coach_id != coach.id:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Добавлять можно только в свои группы")
        if len(group.members) >= group.capacity:
            raise HTTPException(status.HTTP_409_CONFLICT, f"Группа заполнена (лимит {group.capacity})")
        user = User(club_id=ctx.club_id, email=email, hashed_password=hash_password(payload.password),
                    full_name=payload.full_name, phone=payload.phone, role=Role.athlete)
        db.add(user)
        db.flush()
        athlete = Athlete(club_id=ctx.club_id, user_id=user.id, full_name=payload.full_name, phone=payload.phone,
                          email=email, birth_date=payload.birth_date, gender=payload.gender, branch_id=group.branch_id)
        db.add(athlete)
        db.flush()
        db.add(GroupMember(group_id=group.id, athlete_id=athlete.id))
        notify_group_join(db, group, athlete)
        db.commit()
        return TeamPerson(user_id=user.id, athlete_id=athlete.id, role="athlete", full_name=athlete.full_name,
                          email=email, phone=athlete.phone, groups=[group.name], has_account=True)

    # parent: children must train in this coach's groups
    my_athletes = set(
        db.scalars(select(GroupMember.athlete_id).join(Group).where(Group.coach_id == coach.id))
    )
    if not set(payload.child_ids) <= my_athletes:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Можно привязать только спортсменов из ваших групп")
    user = User(club_id=ctx.club_id, email=email, hashed_password=hash_password(payload.password),
                full_name=payload.full_name, phone=payload.phone, role=Role.parent)
    db.add(user)
    db.flush()
    children = db.scalars(select(Athlete).where(Athlete.id.in_(payload.child_ids))).all()
    for child in children:
        db.execute(parent_links.insert().values(parent_user_id=user.id, athlete_id=child.id))
    db.commit()
    return TeamPerson(user_id=user.id, role="parent", full_name=user.full_name, email=email, phone=user.phone,
                      children=[c.full_name for c in children], has_account=True)
