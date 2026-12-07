"""
Generic tenant-aware CRUD router factory.

Simple resources (branches, halls, tariffs, expenses, ...) share identical
list/get/create/update/delete logic. Instead of copy-pasting five endpoints per
resource we declare them once and keep the business-heavy routers hand-written.
"""

from collections.abc import Callable, Sequence
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import Ctx, ensure_fks, get_owned, tenant
from app.core.database import Base, get_db
from app.core.enums import Role
from app.schemas.common import Schema


def build_crud_router(
    *,
    model: type[Base],
    prefix: str,
    tag: str,
    create_schema: type[Schema],
    update_schema: type[Schema],
    read_schema: type[Schema],
    read_roles: Sequence[Role] = (),
    write_roles: Sequence[Role] = (),
    search_fields: Sequence[str] = (),
    filter_fields: Sequence[str] = (),
    fk_models: dict[str, type[Base]] | None = None,
    order_by: Callable[[], Any] | None = None,
    label: str = "Объект",
) -> APIRouter:
    router = APIRouter(prefix=prefix, tags=[tag])
    fk_models = fk_models or {}
    read_dep = tenant(*read_roles)
    write_dep = tenant(*write_roles)

    @router.get("", response_model=list[read_schema], summary=f"List {tag}")
    def list_items(
        request: Request,
        ctx: Ctx = Depends(read_dep),
        db: Session = Depends(get_db),
        q: str | None = Query(None, description="Поиск"),
        skip: int = Query(0, ge=0),
        limit: int = Query(200, ge=1, le=1000),
    ):
        stmt = select(model).where(model.club_id == ctx.club_id)
        if q and search_fields:
            stmt = stmt.where(or_(*[getattr(model, f).ilike(f"%{q}%") for f in search_fields]))
        for field in filter_fields:
            value = request.query_params.get(field)
            if value not in (None, ""):
                column = getattr(model, field)
                if value.lower() in ("true", "false"):
                    stmt = stmt.where(column.is_(value.lower() == "true"))
                else:
                    stmt = stmt.where(column == value)
        stmt = stmt.order_by(*(order_by() if order_by else [model.id.desc()]))
        return db.scalars(stmt.offset(skip).limit(limit)).unique().all()

    @router.get("/{item_id}", response_model=read_schema, summary=f"Get {tag}")
    def get_item(item_id: int, ctx: Ctx = Depends(read_dep), db: Session = Depends(get_db)):
        return get_owned(db, model, item_id, ctx.club_id, label)

    @router.post("", response_model=read_schema, status_code=status.HTTP_201_CREATED, summary=f"Create {tag}")
    def create_item(payload: create_schema, ctx: Ctx = Depends(write_dep), db: Session = Depends(get_db)):  # type: ignore[valid-type]
        data = payload.model_dump()
        ensure_fks(db, ctx.club_id, data, fk_models)
        obj = model(**data, club_id=ctx.club_id)
        db.add(obj)
        _commit(db)
        db.refresh(obj)
        return obj

    @router.patch("/{item_id}", response_model=read_schema, summary=f"Update {tag}")
    def update_item(
        item_id: int,
        payload: update_schema,  # type: ignore[valid-type]
        ctx: Ctx = Depends(write_dep),
        db: Session = Depends(get_db),
    ):
        obj = get_owned(db, model, item_id, ctx.club_id, label)
        data = payload.model_dump(exclude_unset=True)
        ensure_fks(db, ctx.club_id, data, fk_models)
        for key, value in data.items():
            setattr(obj, key, value)
        _commit(db)
        db.refresh(obj)
        return obj

    @router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT, summary=f"Delete {tag}")
    def delete_item(item_id: int, ctx: Ctx = Depends(write_dep), db: Session = Depends(get_db)):
        obj = get_owned(db, model, item_id, ctx.club_id, label)
        db.delete(obj)
        _commit(db)

    return router


def _commit(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Операция нарушает целостность данных (дубликат или объект используется)",
        ) from exc
