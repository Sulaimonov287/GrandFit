from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from app.api.deps import DB, StaffCtx, get_owned
from app.core.enums import LeadStatus
from app.models import Athlete, Lead
from app.schemas.billing import LeadRead
from app.schemas.people import AthleteRead

router = APIRouter(prefix="/crm", tags=["CRM"])


@router.get("/funnel", summary="Воронка лидов")
def funnel(ctx: StaffCtx, db: DB):
    counts = dict(
        db.execute(select(Lead.status, func.count(Lead.id)).where(Lead.club_id == ctx.club_id).group_by(Lead.status)).all()
    )
    total = sum(counts.values()) or 1
    converted = counts.get(LeadStatus.converted, 0)
    return {
        "stages": [{"status": s.value, "count": counts.get(s, 0)} for s in LeadStatus],
        "conversion_rate": round(converted / total * 100, 1),
    }


@router.post("/leads/{lead_id}/convert", response_model=AthleteRead, summary="Конвертировать лида в спортсмена")
def convert_lead(lead_id: int, ctx: StaffCtx, db: DB):
    lead = get_owned(db, Lead, lead_id, ctx.club_id, "Лид")
    if lead.athlete_id:
        raise HTTPException(status.HTTP_409_CONFLICT, "Лид уже конвертирован")
    athlete = Athlete(
        club_id=ctx.club_id, full_name=lead.full_name, phone=lead.phone, email=lead.email, goal=lead.note
    )
    db.add(athlete)
    db.flush()
    lead.athlete_id = athlete.id
    lead.status = LeadStatus.converted
    db.commit()
    db.refresh(athlete)
    return athlete


@router.patch("/leads/{lead_id}/status", response_model=LeadRead)
def move_lead(lead_id: int, new_status: LeadStatus, ctx: StaffCtx, db: DB):
    lead = get_owned(db, Lead, lead_id, ctx.club_id, "Лид")
    lead.status = new_status
    db.commit()
    return lead
