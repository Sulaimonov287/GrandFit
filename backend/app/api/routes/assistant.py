"""AI assistant API: Server-Sent Events stream of the answer + per-user conversation history."""

import json
from typing import Literal
from datetime import datetime

from fastapi import APIRouter, HTTPException, status
from fastapi.responses import StreamingResponse
from pydantic import Field
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.core.config import settings
from app.models import AssistantConversation
from app.schemas.common import Schema
from app.services.assistant import agent, ollama

router = APIRouter(prefix="/assistant", tags=["AI assistant"])


class ChatIn(Schema):
    message: str = Field(min_length=1, max_length=4000)
    conversation_id: int | None = None
    page: str | None = Field(default=None, max_length=200)
    lang: Literal["ru", "tg", "en"] = "ru"  # interface language — the answer comes in it


class ConversationRead(Schema):
    id: int
    title: str
    updated_at: datetime


class MessageRead(Schema):
    id: int
    role: str
    content: str
    tools_used: list[str] = []
    created_at: datetime


def _own(db: DB, user_id: int, conversation_id: int) -> AssistantConversation:
    conv = db.get(AssistantConversation, conversation_id)
    if conv is None or conv.user_id != user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Диалог не найден")
    return conv


@router.get("/status", summary="Подключён ли ассистент")
def assistant_status(user: CurrentUser):
    # the assistant always works: "claude" with a key in backend/.env, "ollama" with the free local
    # model running, otherwise the built-in keyword mode "local"
    if agent.is_configured():
        mode, model = "claude", settings.AI_MODEL
    elif ollama.available():
        mode, model = "ollama", ollama.model_name()
        if user.club_id is not None:
            ollama.warm_up(user.id)  # panel just opened: get the model ready for the first question
    else:
        mode, model = "local", None
    return {"configured": True, "mode": mode, "model": model, "available": user.club_id is not None}


@router.get("/conversations", response_model=list[ConversationRead])
def conversations(user: CurrentUser, db: DB):
    return db.scalars(
        select(AssistantConversation).where(AssistantConversation.user_id == user.id).order_by(AssistantConversation.updated_at.desc()).limit(30)
    ).all()


@router.get("/conversations/{conversation_id}/messages", response_model=list[MessageRead])
def conversation_messages(conversation_id: int, user: CurrentUser, db: DB):
    return _own(db, user.id, conversation_id).messages


@router.delete("/conversations/{conversation_id}", status_code=204)
def delete_conversation(conversation_id: int, user: CurrentUser, db: DB):
    db.delete(_own(db, user.id, conversation_id))
    db.commit()


@router.post("/chat", summary="Задать вопрос (ответ стримится как text/event-stream)")
def chat(payload: ChatIn, user: CurrentUser, db: DB):
    if user.club_id is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Ассистент доступен пользователям клуба")
    if not agent.check_rate_limit(user.id):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Слишком много вопросов подряд — подождите несколько минут")

    if payload.conversation_id:
        conv = _own(db, user.id, payload.conversation_id)
    else:
        conv = AssistantConversation(user_id=user.id, club_id=user.club_id)
        db.add(conv)
        db.commit()
        db.refresh(conv)

    def events():
        yield f"data: {json.dumps({'type': 'start', 'conversation_id': conv.id})}\n\n"
        for event in agent.run_turn(user_id=user.id, conversation_id=conv.id, text=payload.message.strip(), page=payload.page, lang=payload.lang):
            yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
