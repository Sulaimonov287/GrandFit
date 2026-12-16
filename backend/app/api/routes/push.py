"""Web Push subscriptions of the signed-in user (phone / computer notifications)."""

from fastapi import APIRouter, HTTPException, status
from pydantic import Field
from sqlalchemy import delete, select

from app.api.deps import DB, CurrentUser
from app.models import PushSubscription
from app.schemas.common import Schema
from app.services import push

router = APIRouter(prefix="/push", tags=["Push"])


class SubKeys(Schema):
    p256dh: str = Field(min_length=10, max_length=200)
    auth: str = Field(min_length=8, max_length=100)


class SubscriptionIn(Schema):
    endpoint: str = Field(min_length=10, max_length=1000)
    keys: SubKeys
    user_agent: str | None = Field(None, max_length=300)


class EndpointIn(Schema):
    endpoint: str = Field(max_length=1000)


@router.get("/public-key", summary="Ключ сервера для подписки браузера")
def public_key():
    return {"public_key": push.public_key()}


@router.get("/status", summary="Включены ли уведомления на этом устройстве")
def push_status(user: CurrentUser, db: DB, endpoint: str | None = None):
    devices = db.scalars(select(PushSubscription).where(PushSubscription.user_id == user.id)).all()
    return {"devices": len(devices), "this_device": bool(endpoint) and any(d.endpoint == endpoint for d in devices)}


@router.post("/subscribe", status_code=201, summary="Включить уведомления на этом устройстве")
def subscribe(payload: SubscriptionIn, user: CurrentUser, db: DB):
    if not payload.endpoint.startswith("https://"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Неверная подписка")
    sub = db.scalar(select(PushSubscription).where(PushSubscription.endpoint == payload.endpoint))
    if sub is None:
        sub = PushSubscription(endpoint=payload.endpoint, user_id=user.id, p256dh=payload.keys.p256dh, auth=payload.keys.auth)
        db.add(sub)
    else:  # the same browser, maybe another account signed in now
        sub.user_id = user.id
        sub.p256dh = payload.keys.p256dh
        sub.auth = payload.keys.auth
    sub.user_agent = payload.user_agent
    db.commit()
    return {"detail": "Уведомления включены"}


@router.post("/unsubscribe", status_code=204, summary="Выключить уведомления на этом устройстве")
def unsubscribe(payload: EndpointIn, user: CurrentUser, db: DB):
    db.execute(delete(PushSubscription).where(PushSubscription.endpoint == payload.endpoint, PushSubscription.user_id == user.id))
    db.commit()


@router.post("/test", summary="Прислать тестовое уведомление на мои устройства")
def test_push(user: CurrentUser, db: DB):
    n = push.send(db, [user.id], "GrandFit", "Уведомления работают! Так будут приходить напоминания о тренировках.", url="/", tag="test")
    if not n:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "На ваших устройствах уведомления не включены")
    return {"detail": f"Отправлено на устройств: {n}"}
