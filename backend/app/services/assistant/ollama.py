"""
Free local neural network through Ollama (https://ollama.com), used when there is no Anthropic key.

Small models on a laptop CPU read long prompts slowly and call tools unreliably, so the
work is split:
  * typical requests (schedule, subscription, ration, water…) are answered instantly and
    exactly by the keyword engine in `local.py` over the real tools;
  * everything else — free-form questions and conversation — goes to the model with a
    COMPACT prompt: rules + this role's site map + a short fact sheet about the club.
The prompt prefix (system message) is stable for a club/role/day, so Ollama reuses its
KV cache and only the new question has to be processed.
"""

import json
import logging
import threading
import time
from collections.abc import Iterator
from datetime import date

import httpx

from app.api.deps import Ctx
from app.core.config import settings
from app.core.enums import Role
from app.services.assistant.local import PAGES, _allowed
from app.services.assistant.tools import NoInput, get_club_info

log = logging.getLogger("grandfit.assistant.ollama")

_status: dict = {"at": 0.0, "ok": False}
_facts: dict[int, tuple[float, str]] = {}

ROLE_NAMES = {Role.club_admin: "владелец клуба", Role.manager: "менеджер", Role.coach: "тренер",
              Role.athlete: "спортсмен", Role.parent: "родитель", Role.home_athlete: "спортсмен (тренируется дома)", Role.super_admin: "администратор платформы"}
WEEKDAYS = ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"]

RULES = """Ты — ассистент GrandFit, приложения спортивного клуба. Отвечай по-русски, коротко и по делу: 1–4 предложения или короткий список. Без вступлений.
Правила:
- Факты о клубе бери только из блока «Клуб». Если нужных данных нет — честно скажи и подскажи раздел или к кому обратиться. Ничего не выдумывай: ни цен, ни имён, ни расписания.
- Ссылки на разделы давай в формате [Название](/путь), только из списка «Разделы».
- Ты не принимаешь оплату, не меняешь абонементы, роли и пароли — это делает администратор клуба.
- О травмах, боли и болезнях — только общие советы и рекомендация обратиться к врачу и тренеру.
- Для точных данных пользователь может спросить коротко: «когда тренировка», «сколько занятий осталось», «что у меня сегодня», «добавь банан в рацион», «выпил стакан воды»."""


def model_name() -> str:
    return settings.OLLAMA_MODEL


def available() -> bool:
    """Ollama is running and the model is downloaded (cached for 15 s)."""
    now = time.monotonic()
    if now - _status["at"] < 15:
        return _status["ok"]
    ok = False
    try:
        tags = httpx.get(f"{settings.OLLAMA_URL}/api/tags", timeout=1.5).json()
        want = model_name()
        names = {m["name"] for m in tags.get("models", [])}
        ok = want in names or f"{want}:latest" in names
    except Exception:
        ok = False
    _status.update(at=now, ok=ok)
    return ok


def _club_facts(db, ctx: Ctx) -> str:
    cached = _facts.get(ctx.club_id)
    if cached and time.monotonic() - cached[0] < 300:
        return cached[1]
    c = get_club_info(db, ctx, NoInput())
    cur = c.get("currency") or ""
    lines = [f"Название: {c['name']}"]
    if c.get("description"):
        lines.append(f"Описание: {c['description']}")
    contacts = ", ".join(x for x in (c.get("phone"), c.get("email"), c.get("website")) if x)
    if contacts:
        lines.append(f"Контакты: {contacts}")
    for b in c["branches"]:
        lines.append(f"Филиал {b['name']}: {b.get('address') or '—'}" + (f", часы: {b['hours']}" if b.get("hours") else ""))
    if c["directions"]:
        lines.append("Направления: " + ", ".join(c["directions"]))
    for co in c["coaches"]:
        lines.append(f"Тренер {co['name']}" + (f" — {co['specialization']}" if co.get("specialization") else "")
                     + (f", стаж {co['experience_years']} лет" if co.get("experience_years") else ""))
    for t in c["tariffs"]:
        lines.append(f"Тариф «{t['name']}»: {t['price']:.0f} {cur}, {t['days']} дн." + (f", {t['visits']} занятий" if t.get("visits") else ", безлимит"))
    text = "\n".join(lines)
    _facts[ctx.club_id] = (time.monotonic(), text)
    return text


def _system(db, ctx: Ctx) -> str:
    role = ctx.user.role
    pages = "\n".join(f"- [{name}]({path}) — {hint}" for _stems, path, name, roles, hint in PAGES if _allowed(roles, role))
    today = date.today()
    # shared part first (same for everyone in this club with this role) so Ollama's prompt cache is reused;
    # the per-user line goes last
    return (
        f"{RULES}\n\nРазделы:\n{pages}\n\nКлуб:\n{_club_facts(db, ctx)}\n\n"
        f"Сегодня {WEEKDAYS[today.weekday()]}, {today:%d.%m.%Y}. "
        f"Пользователь: {ctx.user.full_name}, роль — {ROLE_NAMES.get(role, role)}."
    )


OPTIONS = {"temperature": 0.3, "num_ctx": 3072, "num_predict": 350}
_warmed: dict[int, float] = {}


def warm_up(user_id: int) -> None:
    """
    Called when the assistant panel opens: loads the model and pre-reads this user's system
    prompt in the background, so the first real question is answered in seconds, not a minute.
    """
    now = time.monotonic()
    if now - _warmed.get(user_id, 0) < 240:
        return
    _warmed[user_id] = now

    def run():
        from app.core.database import SessionLocal
        from app.models import User

        db = SessionLocal()
        try:
            user = db.get(User, user_id)
            ctx = Ctx(user=user, club_id=user.club_id)
            body = {"model": model_name(), "messages": [{"role": "system", "content": _system(db, ctx)}], "stream": False,
                    "keep_alive": "10m", "options": {**OPTIONS, "num_predict": 1}}
            httpx.post(f"{settings.OLLAMA_URL}/api/chat", json=body, timeout=240)
        except Exception:
            log.warning("ollama warm-up failed", exc_info=True)
        finally:
            db.close()

    threading.Thread(target=run, daemon=True).start()


LANG_HINT = {"tg": "Ҷавобро бо забони тоҷикӣ нависед.", "en": "Answer in English."}


def stream_answer(db, ctx: Ctx, history: list[dict], text: str, lang: str = "ru") -> Iterator[str]:
    """Yields text deltas from the local model. Raises on connection problems."""
    # the language hint rides on the user message: the system prompt stays identical, so its cache is reused
    question = f"{text}\n\n({LANG_HINT[lang]})" if lang in LANG_HINT else text
    messages = [{"role": "system", "content": _system(db, ctx)}, *history[-6:], {"role": "user", "content": question}]
    body = {
        "model": model_name(),
        "messages": messages,
        "stream": True,
        "think": False,  # thinking models (qwen3) would spend minutes on a CPU
        # smaller context = less RAM (on a 16 GB laptop Windows otherwise grows the page file on C:);
        # unload after 10 idle minutes to give the memory back
        "keep_alive": "10m",
        "options": OPTIONS,
    }
    for attempt in range(2):
        with httpx.stream("POST", f"{settings.OLLAMA_URL}/api/chat", json=body, timeout=httpx.Timeout(10, read=180)) as r:
            if r.status_code == 400 and attempt == 0:
                # older models reject the "think" flag — retry without it
                r.read()
                body.pop("think", None)
                continue
            r.raise_for_status()
            yield from _read(r)
            return


def _read(r) -> Iterator[str]:
    for line in r.iter_lines():
        if not line:
            continue
        chunk = json.loads(line)
        if chunk.get("error"):
            raise RuntimeError(chunk["error"])
        delta = (chunk.get("message") or {}).get("content") or ""
        if delta:
            yield delta
        if chunk.get("done"):
            break
