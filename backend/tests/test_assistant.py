"""AI assistant loop tested with a scripted fake Claude client (no network, no cost)."""

import json
from datetime import date, timedelta
from types import SimpleNamespace as NS

import pytest

from app.services.assistant import agent
from app.services.assistant.tools import TOOLS
from tests.conftest import API


class FakeStream:
    def __init__(self, response):
        self.response = response

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def __iter__(self):
        for block in self.response.content:
            if block.type == "text":
                half = len(block.text) // 2
                for chunk in (block.text[:half], block.text[half:]):
                    yield NS(type="text", text=chunk)

    def get_final_message(self):
        return self.response


def _plain(o):
    return getattr(o, "__dict__", str(o))


class FakeClient:
    """Replays scripted responses and records every request it received."""

    def __init__(self, script):
        self.script = list(script)
        self.requests = []
        self.beta = NS(messages=NS(stream=self._stream))

    def _stream(self, **kwargs):
        self.requests.append(json.loads(json.dumps(kwargs, default=_plain)))
        return FakeStream(self.script.pop(0))


def tool_use(name, inp, id_="toolu_1"):
    return NS(type="tool_use", id=id_, name=name, input=inp)


def text(t):
    return NS(type="text", text=t)


def response(*blocks, stop="end_turn"):
    return NS(content=list(blocks), stop_reason=stop)


def sse(resp):
    return [json.loads(line[6:]) for line in resp.text.splitlines() if line.startswith("data: ")]


@pytest.fixture
def fake(monkeypatch):
    def install(*script):
        claude = FakeClient(script)
        monkeypatch.setattr(agent, "_client", lambda: claude)
        monkeypatch.setattr(agent, "is_configured", lambda: True)
        return claude

    return install


def test_tool_schemas_are_flat():
    for t in TOOLS:
        dumped = json.dumps(t.schema())
        assert "$ref" not in dumped and "$defs" not in dumped, t.name


def test_status_modes(client, athlete, monkeypatch):
    monkeypatch.setattr(agent, "is_configured", lambda: False)
    monkeypatch.setattr(agent.ollama, "available", lambda: False)
    assert client.get(f"{API}/assistant/status", headers=athlete).json()["mode"] == "local"
    monkeypatch.setattr(agent.ollama, "available", lambda: True)
    warmed = []
    monkeypatch.setattr(agent.ollama, "warm_up", warmed.append)
    assert client.get(f"{API}/assistant/status", headers=athlete).json()["mode"] == "ollama"
    assert warmed  # opening the panel prepares the local model
    monkeypatch.setattr(agent, "is_configured", lambda: True)
    assert client.get(f"{API}/assistant/status", headers=athlete).json()["mode"] == "claude"


# ---------------------------------------------------------------- built-in mode (no key)
@pytest.fixture
def local_mode(monkeypatch):
    monkeypatch.setattr(agent, "is_configured", lambda: False)
    monkeypatch.setattr(agent.ollama, "available", lambda: False)
    monkeypatch.setattr(agent._time, "sleep", lambda s: None)
    monkeypatch.setattr(agent, "_client", lambda: (_ for _ in ()).throw(AssertionError("Claude must not be called")))


def ask(client, headers, message):
    events = sse(client.post(f"{API}/assistant/chat", json={"message": message}, headers=headers))
    assert events[-1]["type"] == "done", events
    return "".join(e["delta"] for e in events if e["type"] == "text"), events


def test_local_member_actions_really_change_data(client, athlete, local_mode):
    reply, events = ask(client, athlete, "Добавь в рацион банан на перекус")
    assert "Банан" in reply and "changed" in [e["type"] for e in events]
    plans = client.get(f"{API}/plans/nutrition", headers=athlete).json()
    own = next(p for p in plans if p["title"] == "Мой рацион (личный)")
    banana = next(i for m in own["meals"] for i in m["items"] if i["food"] == "Банан")
    assert banana["kcal"] == 105

    reply, _ = ask(client, athlete, "Я выпил 2 стакана воды")
    assert "+500 мл" in reply
    reply, _ = ask(client, athlete, "спал 8 часов, вес 72.5")
    assert "сон **8 ч**" in reply and "72.5" in reply

    reply, _ = ask(client, athlete, "Запланируй учёбу завтра в 15:00")
    assert "Учёбу" in reply and "15:00–16:00" in reply
    day = (date.today() + timedelta(days=1)).isoformat()
    titles = [e["title"] for e in client.get(f"{API}/me/day", params={"day": day}, headers=athlete).json()["events"]]
    assert "Учёбу" in titles


@pytest.mark.parametrize("question, expect", [
    ("Сколько занятий осталось в абонементе?", "Абонемент"),
    ("Когда моя следующая тренировка?", "/schedule"),
    ("Что у меня сегодня?", "/my-day"),
    ("Покажи мой рацион и программу", "/my-plans"),
    ("Покажи мой рацион", "Планы для"),  # a question, never an "add food" action
    ("Какой у меня рацион?", "Планы для"),
    ("Адрес и телефон клуба", "Телефон"),
    ("Сколько стоит абонемент?", "Тарифы"),
    ("Как написать тренеру?", "/chat"),
    ("Где мой QR пропуск?", "/cabinet"),
    ("Как включить тёмную тему?", "ползунки"),
    ("Забыл пароль", "пароль"),
    ("привет", "базовом режиме"),
    ("абракадабра", "не понял"),
])
def test_local_member_questions(client, athlete, local_mode, question, expect):
    reply, _ = ask(client, athlete, question)
    assert expect in reply, reply


@pytest.mark.parametrize("question, expect", [
    ("Как дела в клубе?", "Выручка"),
    ("У кого скоро закончатся абонементы?", "/subscriptions"),
    ("Как принять заявку тренера?", "/coaches"),
    ("Как подключить почту gmail?", "/settings"),
    ("Найди спортсмена Ашуров", "/athletes/"),
    ("Где финансы?", "/finance"),
])
def test_local_admin_questions(client, admin, local_mode, question, expect):
    reply, _ = ask(client, admin, question)
    assert expect in reply, reply


def test_local_coach_scope(client, coach, local_mode):
    assert "/my-team" in ask(client, coach, "Как зарегистрировать спортсмена?")[0]
    assert "Не нашёл" in ask(client, coach, "найди Ашуров")[0]  # not in this coach's groups
    assert "Ваши группы" in ask(client, coach, "мои группы")[0]
    assert "/finance" not in ask(client, coach, "где финансы")[0]  # admins only


def test_athlete_adds_food_through_tool(client, athlete, fake):
    claude = fake(
        response(tool_use("add_food_to_my_ration", {"food": "Протеиновый батончик", "meal_name": "Перекус", "kcal": 200, "protein": 20}), stop="tool_use"),
        response(text("Добавил **протеиновый батончик** в перекус. [Открыть рацион](/my-plans)")),
    )
    r = client.post(f"{API}/assistant/chat", json={"message": "Забыл добавить батончик в рацион", "page": "/my-day"}, headers=athlete)
    events = sse(r)
    kinds = [e["type"] for e in events]
    assert kinds[0] == "start" and "tool" in kinds and "changed" in kinds and kinds[-1] == "done"
    assert "".join(e["delta"] for e in events if e["type"] == "text").startswith("Добавил")

    # the food really landed in the athlete's OWN plan; the coach's plan is untouched
    plans = client.get(f"{API}/plans/nutrition", headers=athlete).json()
    own = next(p for p in plans if p["title"] == "Мой рацион (личный)")
    assert any(i["food"] == "Протеиновый батончик" for m in own["meals"] for i in m["items"])
    coach_plan = next(p for p in plans if p["title"] == "Рацион: набор формы")
    assert all(i["food"] != "Протеиновый батончик" for m in coach_plan["meals"] for i in m["items"])

    # request shape: cached system prompt, per-request context as the LAST message (role system),
    # tool results answered in one user message, role-scoped tool list
    first, second = claude.requests
    assert first["model"] == "claude-opus-5-5"
    assert first["system"][0]["cache_control"]["type"] == "ephemeral"
    assert first["fallbacks"] == "default" and first["betas"] == ["server-side-fallback-2026-07-01"]
    assert first["messages"][-1]["role"] == "system" and "роль — спортсмен" in first["messages"][-1]["content"]
    names = {t["name"] for t in first["tools"]}
    assert {"add_food_to_my_ration", "get_my_day"} <= names and "search_athletes" not in names
    assert all(t["eager_input_streaming"] for t in first["tools"])
    assert second["messages"][-1]["role"] == "user" and second["messages"][-1]["content"][0]["type"] == "tool_result"

    # history persisted for this user
    conv_id = events[-1]["conversation_id"]
    msgs = client.get(f"{API}/assistant/conversations/{conv_id}/messages", headers=athlete).json()
    assert [m["role"] for m in msgs] == ["user", "assistant"] and msgs[1]["tools_used"] == ["add_food_to_my_ration"]


def test_forbidden_tool_and_bad_input_are_errors_not_crashes(client, athlete, fake):
    claude = fake(
        response(tool_use("search_athletes", {"query": "Иван"}, "t1"), tool_use("update_my_daily_log", {"mood": 9}, "t2"), stop="tool_use"),
        response(text("Не получилось.")),
    )
    events = sse(client.post(f"{API}/assistant/chat", json={"message": "x"}, headers=athlete))
    assert events[-1]["type"] == "done"
    results = claude.requests[1]["messages"][-1]["content"]
    assert len(results) == 2 and all(r["is_error"] for r in results)
    assert "недоступен" in results[0]["content"] and "INVALID_INPUT" in results[1]["content"]


def test_coach_search_is_scoped_and_history_is_private(client, coach, athlete, fake):
    claude = fake(
        response(tool_use("search_athletes", {"query": "Ашуров"}), stop="tool_use"),
        response(text("Нашёл.")),
    )
    events = sse(client.post(f"{API}/assistant/chat", json={"message": "найди Ашурова"}, headers=coach))
    found = json.loads(claude.requests[1]["messages"][-1]["content"][0]["content"])
    assert found["count"] == 0  # they train with the basketball coach, not in this boxing coach's groups
    conv_id = events[-1]["conversation_id"]
    assert client.get(f"{API}/assistant/conversations/{conv_id}/messages", headers=athlete).status_code == 404


def test_refusal_is_handled(client, athlete, fake):
    fake(response(stop="refusal"))
    events = sse(client.post(f"{API}/assistant/chat", json={"message": "?"}, headers=athlete))
    assert events[-1]["type"] == "done" and any("не могу" in e.get("delta", "") for e in events)


def test_truncated_tool_call_is_never_executed(client, athlete, fake):
    fake(response(tool_use("add_my_event", {"title": "Школа"}), stop="max_tokens"))
    events = sse(client.post(f"{API}/assistant/chat", json={"message": "добавь"}, headers=athlete))
    assert "changed" not in [e["type"] for e in events] and events[-1]["type"] == "done"


def test_echo_content_drops_declined_blocks_before_fallback():
    content = [NS(type="thinking"), NS(type="tool_use"), NS(type="text"), NS(type="fallback"), NS(type="thinking"), NS(type="tool_use")]
    assert [b.type for b in agent._echo_content(content)] == ["text", "fallback", "thinking", "tool_use"]


def test_ollama_gets_free_questions_engine_keeps_exact_ones(client, athlete, local_mode, monkeypatch):
    seen = []

    def fake_stream(db, ctx, history, text, lang="ru"):
        seen.append(text)
        assert "Клуб:" in agent.ollama._system(db, ctx)  # club fact sheet is in the prompt
        yield "Перед тренировкой "
        yield "лучше поесть за 1.5–2 часа."

    monkeypatch.setattr(agent.ollama, "available", lambda: True)
    monkeypatch.setattr(agent.ollama, "stream_answer", fake_stream)
    reply, events = ask(client, athlete, "Что лучше съесть перед тренировкой, чтобы были силы?")
    assert reply == "Перед тренировкой лучше поесть за 1.5–2 часа." and seen
    # an exact request never reaches the model
    reply, _ = ask(client, athlete, "Сколько занятий осталось в абонементе?")
    assert "Абонемент" in reply and len(seen) == 1


def test_ollama_failure_falls_back(client, athlete, local_mode, monkeypatch):
    def broken(*a):
        raise ConnectionError("down")
        yield

    monkeypatch.setattr(agent.ollama, "available", lambda: True)
    monkeypatch.setattr(agent.ollama, "stream_answer", broken)
    reply, _ = ask(client, athlete, "расскажи что-нибудь интересное про спорт")
    assert "базовом режиме" in reply
