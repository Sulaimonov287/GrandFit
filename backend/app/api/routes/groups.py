from fastapi import APIRouter, HTTPException, status
from sqlalchemy import or_, select

from app.api.deps import DB, MemberCtx, StaffCtx, ensure_fks, get_owned
from app.core.enums import MemberRole
from app.models import Athlete, Branch, Coach, Group, GroupMember, Hall, SportDirection
from app.services.schedule import notify_group_join
from app.schemas.training import (
    GroupBase,
    GroupDetail,
    GroupMemberAdd,
    GroupMemberRead,
    GroupMemberUpdate,
    GroupRead,
    GroupUpdate,
    TransferIn,
)

router = APIRouter(prefix="/groups", tags=["Groups"])

FKS = {"branch_id": Branch, "direction_id": SportDirection, "coach_id": Coach, "hall_id": Hall}


def _read(group: Group) -> GroupRead:
    return GroupRead.model_validate(group).model_copy(update={"members_count": len(group.members)})


def _detail(group: Group) -> GroupDetail:
    return GroupDetail.model_validate(group).model_copy(update={"members_count": len(group.members)})


@router.get("", response_model=list[GroupRead])
def list_groups(
    ctx: MemberCtx,
    db: DB,
    q: str | None = None,
    direction_id: int | None = None,
    coach_id: int | None = None,
    branch_id: int | None = None,
    is_active: bool | None = None,
):
    stmt = select(Group).where(Group.club_id == ctx.club_id)
    if q:
        stmt = stmt.where(or_(Group.name.ilike(f"%{q}%"), Group.description.ilike(f"%{q}%")))
    for column, value in ((Group.direction_id, direction_id), (Group.coach_id, coach_id), (Group.branch_id, branch_id)):
        if value:
            stmt = stmt.where(column == value)
    if is_active is not None:
        stmt = stmt.where(Group.is_active.is_(is_active))
    return [_read(g) for g in db.scalars(stmt.order_by(Group.name))]


@router.post("", response_model=GroupDetail, status_code=201)
def create_group(payload: GroupBase, ctx: StaffCtx, db: DB):
    data = payload.model_dump()
    ensure_fks(db, ctx.club_id, data, FKS)
    group = Group(**data, club_id=ctx.club_id)
    db.add(group)
    db.commit()
    db.refresh(group)
    return _detail(group)


@router.get("/{group_id}", response_model=GroupDetail)
def get_group(group_id: int, ctx: MemberCtx, db: DB):
    return _detail(get_owned(db, Group, group_id, ctx.club_id, "Группа"))


@router.patch("/{group_id}", response_model=GroupDetail)
def update_group(group_id: int, payload: GroupUpdate, ctx: StaffCtx, db: DB):
    group = get_owned(db, Group, group_id, ctx.club_id, "Группа")
    data = payload.model_dump(exclude_unset=True)
    ensure_fks(db, ctx.club_id, data, FKS)
    for key, value in data.items():
        setattr(group, key, value)
    db.commit()
    db.refresh(group)
    return _detail(group)


@router.delete("/{group_id}", status_code=204)
def delete_group(group_id: int, ctx: StaffCtx, db: DB):
    db.delete(get_owned(db, Group, group_id, ctx.club_id, "Группа"))
    db.commit()


# ---------------------------------------------------------------- members
def _check_captain(group: Group, role: MemberRole, member_id: int | None = None) -> None:
    if role == MemberRole.captain and any(m.role == MemberRole.captain and m.id != member_id for m in group.members):
        raise HTTPException(status.HTTP_409_CONFLICT, "В группе уже есть капитан")


@router.post("/{group_id}/members", response_model=GroupMemberRead, status_code=201)
def add_member(group_id: int, payload: GroupMemberAdd, ctx: StaffCtx, db: DB):
    group = get_owned(db, Group, group_id, ctx.club_id, "Группа")
    athlete = get_owned(db, Athlete, payload.athlete_id, ctx.club_id, "Спортсмен")
    if any(m.athlete_id == athlete.id for m in group.members):
        raise HTTPException(status.HTTP_409_CONFLICT, "Спортсмен уже в группе")
    if len(group.members) >= group.capacity:
        raise HTTPException(status.HTTP_409_CONFLICT, f"Группа заполнена (лимит {group.capacity})")
    _check_captain(group, payload.role)
    member = GroupMember(group_id=group.id, athlete_id=athlete.id, role=payload.role, jersey_number=payload.jersey_number)
    member.athlete = athlete
    group.members.append(member)
    notify_group_join(db, group, athlete)
    db.commit()
    db.refresh(member)
    return member


@router.patch("/{group_id}/members/{member_id}", response_model=GroupMemberRead)
def update_member(group_id: int, member_id: int, payload: GroupMemberUpdate, ctx: StaffCtx, db: DB):
    group = get_owned(db, Group, group_id, ctx.club_id, "Группа")
    member = next((m for m in group.members if m.id == member_id), None)
    if member is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Участник не найден")
    data = payload.model_dump(exclude_unset=True)
    if "role" in data:
        _check_captain(group, data["role"], member.id)
    for key, value in data.items():
        setattr(member, key, value)
    db.commit()
    return member


@router.delete("/{group_id}/members/{member_id}", status_code=204)
def remove_member(group_id: int, member_id: int, ctx: StaffCtx, db: DB):
    group = get_owned(db, Group, group_id, ctx.club_id, "Группа")
    member = next((m for m in group.members if m.id == member_id), None)
    if member is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Участник не найден")
    group.members.remove(member)
    db.commit()


@router.post("/{group_id}/transfer", response_model=GroupMemberRead, summary="Перевод спортсмена в другую группу")
def transfer_member(group_id: int, payload: TransferIn, ctx: StaffCtx, db: DB):
    source = get_owned(db, Group, group_id, ctx.club_id, "Группа")
    target = get_owned(db, Group, payload.to_group_id, ctx.club_id, "Группа")
    if source.id == target.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Группы совпадают")
    member = next((m for m in source.members if m.athlete_id == payload.athlete_id), None)
    if member is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Спортсмен не состоит в исходной группе")
    if any(m.athlete_id == payload.athlete_id for m in target.members):
        raise HTTPException(status.HTTP_409_CONFLICT, "Спортсмен уже в целевой группе")
    if len(target.members) >= target.capacity:
        raise HTTPException(status.HTTP_409_CONFLICT, "Целевая группа заполнена")
    athlete = member.athlete
    source.members.remove(member)
    new_member = GroupMember(group_id=target.id, athlete_id=athlete.id)
    new_member.athlete = athlete
    target.members.append(new_member)
    notify_group_join(db, target, athlete)
    db.commit()
    db.refresh(new_member)
    return new_member
