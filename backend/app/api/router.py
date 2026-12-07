from fastapi import APIRouter

from app.api.routes import (
    assistant,
    ai_coach,
    athletes,
    attendance,
    auth,
    chat,
    club,
    coaches,
    crm,
    dashboard,
    finance,
    groups,
    shop,
    messaging,
    myday,
    payments,
    plans,
    platform,
    portal,
    public,
    resources,
    schedule,
    stats,
    subscriptions,
    team,
    tournaments,
    uploads,
)

api_router = APIRouter()

for module in (
    auth,
    club,
    dashboard,
    coaches,
    athletes,
    groups,
    schedule,
    attendance,
    subscriptions,
    finance,
    crm,
    stats,
    tournaments,
    plans,
    myday,
    chat,
    team,
    messaging,
    assistant,
    ai_coach,
    portal,
    platform,
    public,
    shop,
    payments,
    uploads,
):
    api_router.include_router(module.router)

for crud_router in resources.routers:
    api_router.include_router(crud_router)
