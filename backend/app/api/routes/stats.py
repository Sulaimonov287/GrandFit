from collections import defaultdict
from datetime import date
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import or_, select

from app.api.access import athlete_ids_for_user, get_visible_athlete
from app.api.deps import DB, MemberCtx, StaffCtx, get_owned
from app.core.enums import MetricType
from app.models import Athlete, GroupMember, MetricTemplate, SportDirection, StatRecord, TrainingSession
from app.schemas.stats import (
    LeaderboardRow,
    StatRecordCreate,
    StatRecordRead,
    TemplateCreate,
    TemplateRead,
    TemplateUpdate,
)
from app.schemas.training import AthleteMini

router = APIRouter(prefix="/stats", tags=["Sports statistics"])


def _template_read(t: MetricTemplate) -> TemplateRead:
    return TemplateRead.model_validate(t).model_copy(update={"is_global": t.club_id is None})


def _get_template(db: DB, club_id: int, template_id: int) -> MetricTemplate:
    t = db.get(MetricTemplate, template_id)
    if t is None or t.club_id not in (None, club_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Шаблон не найден")
    return t


def validate_values(template: MetricTemplate, values: dict[str, Any]) -> dict[str, Any]:
    """Dynamic schema validation: values must match the metric definitions of the template."""
    defs = {m["key"]: m for m in template.metrics}
    unknown = set(values) - set(defs)
    if unknown:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, f"Неизвестные показатели: {', '.join(sorted(unknown))}")
    clean: dict[str, Any] = {}
    for key, raw in values.items():
        if raw in (None, ""):
            continue
        kind = defs[key].get("type", MetricType.number)
        try:
            if kind == MetricType.number:
                clean[key] = float(raw)
            elif kind == MetricType.boolean:
                clean[key] = raw if isinstance(raw, bool) else str(raw).lower() in ("1", "true", "yes", "да")
            else:
                clean[key] = str(raw)[:200]
        except (TypeError, ValueError):
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, f"«{defs[key]['label']}» должно быть числом"
            ) from None
    if not clean:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Заполните хотя бы один показатель")
    return clean


# ---------------------------------------------------------------- templates
@router.get("/templates", response_model=list[TemplateRead])
def list_templates(ctx: MemberCtx, db: DB, sport_type: str | None = None):
    stmt = select(MetricTemplate).where(or_(MetricTemplate.club_id.is_(None), MetricTemplate.club_id == ctx.club_id))
    if sport_type:
        stmt = stmt.where(MetricTemplate.sport_type == sport_type)
    return [_template_read(t) for t in db.scalars(stmt.order_by(MetricTemplate.club_id.is_(None).desc(), MetricTemplate.name))]


@router.post("/templates", response_model=TemplateRead, status_code=201, summary="Кастомный шаблон метрик")
def create_template(payload: TemplateCreate, ctx: StaffCtx, db: DB):
    if payload.direction_id:
        get_owned(db, SportDirection, payload.direction_id, ctx.club_id, "Направление")
    data = payload.model_dump()
    t = MetricTemplate(**data, club_id=ctx.club_id)
    db.add(t)
    db.commit()
    db.refresh(t)
    return _template_read(t)


@router.patch("/templates/{template_id}", response_model=TemplateRead)
def update_template(template_id: int, payload: TemplateUpdate, ctx: StaffCtx, db: DB):
    t = _get_template(db, ctx.club_id, template_id)
    if t.club_id is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Глобальные шаблоны нельзя изменять — создайте копию")
    data = payload.model_dump(exclude_unset=True)
    if "metrics" in data and data["metrics"] is not None:
        data["metrics"] = [m.model_dump() for m in payload.metrics]
    for key, value in data.items():
        setattr(t, key, value)
    db.commit()
    return _template_read(t)


@router.post("/templates/{template_id}/clone", response_model=TemplateRead, status_code=201)
def clone_template(template_id: int, ctx: StaffCtx, db: DB):
    src = _get_template(db, ctx.club_id, template_id)
    t = MetricTemplate(
        club_id=ctx.club_id,
        name=f"{src.name} (копия)",
        sport_type=src.sport_type,
        description=src.description,
        metrics=list(src.metrics),
    )
    db.add(t)
    db.commit()
    db.refresh(t)
    return _template_read(t)


@router.delete("/templates/{template_id}", status_code=204)
def delete_template(template_id: int, ctx: StaffCtx, db: DB):
    t = _get_template(db, ctx.club_id, template_id)
    if t.club_id is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Глобальные шаблоны нельзя удалить")
    db.delete(t)
    db.commit()


# ---------------------------------------------------------------- records
@router.get("/records", response_model=list[StatRecordRead])
def list_records(
    ctx: MemberCtx,
    db: DB,
    athlete_id: int | None = None,
    template_id: int | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = Query(500, le=5000),
):
    stmt = select(StatRecord).where(StatRecord.club_id == ctx.club_id)
    allowed = athlete_ids_for_user(db, ctx)
    if allowed is not None:
        stmt = stmt.where(StatRecord.athlete_id.in_(allowed))
    if athlete_id:
        stmt = stmt.where(StatRecord.athlete_id == athlete_id)
    if template_id:
        stmt = stmt.where(StatRecord.template_id == template_id)
    if date_from:
        stmt = stmt.where(StatRecord.recorded_on >= date_from)
    if date_to:
        stmt = stmt.where(StatRecord.recorded_on <= date_to)
    return db.scalars(stmt.order_by(StatRecord.recorded_on.desc(), StatRecord.id.desc()).limit(limit)).all()


@router.post("/records", response_model=StatRecordRead, status_code=201)
def create_record(payload: StatRecordCreate, ctx: StaffCtx, db: DB):
    get_owned(db, Athlete, payload.athlete_id, ctx.club_id, "Спортсмен")
    template = _get_template(db, ctx.club_id, payload.template_id)
    if payload.session_id:
        get_owned(db, TrainingSession, payload.session_id, ctx.club_id, "Занятие")
    record = StatRecord(
        club_id=ctx.club_id,
        athlete_id=payload.athlete_id,
        template_id=template.id,
        session_id=payload.session_id,
        recorded_on=payload.recorded_on,
        values=validate_values(template, payload.values),
        note=payload.note,
        recorded_by_id=ctx.user.id,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


@router.delete("/records/{record_id}", status_code=204)
def delete_record(record_id: int, ctx: StaffCtx, db: DB):
    db.delete(get_owned(db, StatRecord, record_id, ctx.club_id, "Запись"))
    db.commit()


# ---------------------------------------------------------------- analytics
@router.get("/athletes/{athlete_id}/summary", summary="Сводка показателей спортсмена по шаблону")
def athlete_summary(athlete_id: int, template_id: int, ctx: MemberCtx, db: DB):
    get_visible_athlete(db, ctx, athlete_id)
    template = _get_template(db, ctx.club_id, template_id)
    records = db.scalars(
        select(StatRecord)
        .where(StatRecord.athlete_id == athlete_id, StatRecord.template_id == template.id)
        .order_by(StatRecord.recorded_on)
    ).all()
    metrics = []
    for m in template.metrics:
        series = [
            {"date": r.recorded_on.isoformat(), "value": r.values[m["key"]]} for r in records if m["key"] in r.values
        ]
        numeric = [p["value"] for p in series if isinstance(p["value"], (int, float))]
        metrics.append(
            {
                **m,
                "series": series,
                "total": sum(numeric) if numeric else None,
                "best": (max(numeric) if m.get("higher_is_better", True) else min(numeric)) if numeric else None,
                "last": series[-1]["value"] if series else None,
            }
        )
    return {"template": _template_read(template), "records": len(records), "metrics": metrics}


@router.get("/leaderboard", response_model=list[LeaderboardRow], summary="Таблица лидеров по метрике")
def leaderboard(
    ctx: MemberCtx,
    db: DB,
    template_id: int,
    metric: str,
    agg: Literal["sum", "max", "min", "avg", "last"] = "sum",
    group_id: int | None = None,
    date_from: date | None = None,
    limit: int = Query(20, le=200),
):
    template = _get_template(db, ctx.club_id, template_id)
    meta = next((m for m in template.metrics if m["key"] == metric), None)
    if meta is None or meta.get("type", "number") != MetricType.number:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Метрика не найдена или не числовая")
    stmt = select(StatRecord).where(StatRecord.club_id == ctx.club_id, StatRecord.template_id == template.id)
    if group_id:
        stmt = stmt.where(StatRecord.athlete_id.in_(select(GroupMember.athlete_id).where(GroupMember.group_id == group_id)))
    if date_from:
        stmt = stmt.where(StatRecord.recorded_on >= date_from)

    values: dict[int, list[float]] = defaultdict(list)
    for r in db.scalars(stmt.order_by(StatRecord.recorded_on)):
        v = r.values.get(metric)
        if isinstance(v, (int, float)):
            values[r.athlete_id].append(float(v))
    if not values:
        return []

    agg_fn = {
        "sum": sum,
        "max": max,
        "min": min,
        "avg": lambda xs: sum(xs) / len(xs),
        "last": lambda xs: xs[-1],
    }[agg]
    athletes = {a.id: a for a in db.scalars(select(Athlete).where(Athlete.id.in_(values)))}
    rows = [
        LeaderboardRow(athlete=AthleteMini.model_validate(athletes[aid]), value=round(agg_fn(xs), 2), records=len(xs))
        for aid, xs in values.items()
        if aid in athletes
    ]
    reverse = meta.get("higher_is_better", True) if agg != "min" else False
    return sorted(rows, key=lambda r: r.value, reverse=reverse)[:limit]
