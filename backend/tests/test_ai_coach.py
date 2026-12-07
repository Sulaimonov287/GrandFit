import pytest
from sqlalchemy import select

import app.services.ai_coach as ai_coach
from app.core.database import SessionLocal
from app.models import NutritionPlan, TrainingPlan
from app.services.ai_coach import builtin
from tests.conftest import API


@pytest.fixture(autouse=True)
def _no_ai_key(monkeypatch):
    monkeypatch.setattr(ai_coach, "is_configured", lambda: False)


@pytest.fixture(autouse=True)
def _restore_plans(client):
    """The DB is shared by the whole session: undo the plans these tests create or deactivate."""
    with SessionLocal() as db:
        before = {m: {p.id: p.is_active for p in db.scalars(select(m))} for m in (TrainingPlan, NutritionPlan)}
    yield
    with SessionLocal() as db:
        for model, state in before.items():
            for plan in db.scalars(select(model)).all():
                if plan.id not in state:
                    db.delete(plan)
                else:
                    plan.is_active = state[plan.id]
        db.commit()


def _gen(client, headers, **body):
    r = client.post(f"{API}/ai-coach/generate", json=body, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def _totals(plan):
    items = [it for m in plan["meals"] for it in m["items"]]
    return {k: sum(it[k] for it in items) for k in ("kcal", "protein")}


def test_cut_vs_bulk_nutrition(client, athlete):
    base = {"kind": "nutrition", "sex": "male", "age": 25, "weight_kg": 80, "height_cm": 180, "activity": "medium"}
    cut = _gen(client, athlete, goal="lose", **base)
    bulk = _gen(client, athlete, goal="gain", **base)
    assert cut["source"] == "builtin" and cut["training"] is None
    c, b = cut["nutrition"], bulk["nutrition"]
    assert c["calories"] < b["calories"]
    assert 1800 <= c["calories"] <= 2600 and 2700 <= b["calories"] <= 3400
    assert c["protein"] == 160  # 2 g per kg on a cut
    # the meals really add up to the target (within 12%)
    for plan in (c, b):
        t = _totals(plan)
        assert abs(t["kcal"] - plan["calories"]) / plan["calories"] < 0.12, (t, plan["calories"])
    assert len(c["meals"]) == 4


def test_restrictions_and_meal_count(client, athlete):
    r = _gen(client, athlete, kind="nutrition", goal="maintain", meals_per_day=5, restrictions="вегетарианец, без орехов")
    foods = {it["food"] for m in r["nutrition"]["meals"] for it in m["items"]}
    assert len(r["nutrition"]["meals"]) == 5
    assert not foods & builtin.MEAT and "Орехи" not in foods


def test_week_program_and_variants(client, athlete):
    r = _gen(client, athlete, kind="training", goal="gain", days_per_week=3, level="intermediate", equipment="gym")
    days = r["training"]["days"]
    assert [d["weekday"] for d in days] == [0, 2, 4]
    assert [d["title"] for d in days] == ["Грудь, плечи, трицепс", "Спина и бицепс", "День ног"]
    assert all(d["exercises"][0]["name"].startswith("Разминка") for d in days)
    home = _gen(client, athlete, kind="training", goal="gain", days_per_week=3, equipment="none")
    assert "Отжимания" in {e["name"] for d in home["training"]["days"] for e in d["exercises"]}
    other = _gen(client, athlete, kind="training", goal="lose", days_per_week=4, variant=1)
    assert len(other["training"]["days"]) == 4


def test_coach_leg_day_and_save_to_group(client, coach):
    r = _gen(client, coach, kind="training", scope="day", focus=["legs"], weekday=2, goal="strength", duration_min=60)
    plan = r["training"]
    assert len(plan["days"]) == 1 and plan["days"][0]["weekday"] == 2 and plan["days"][0]["title"] == "День ног"
    squat = next(e for e in plan["days"][0]["exercises"] if "Присед" in e["name"])
    assert squat["sets"] >= 4 and squat["rest_sec"] >= 150

    combo = _gen(client, coach, kind="training", scope="day", focus=["conditioning", "core"], weekday=4)
    assert "ОФП" in combo["training"]["days"][0]["title"]

    group = client.get(f"{API}/groups", headers=coach).json()[0]
    saved = client.post(f"{API}/ai-coach/save", json={"group_id": group["id"], "training": plan}, headers=coach)
    assert saved.status_code == 200, saved.text
    assert saved.json()["athletes"] == len(saved.json()["created"]["training"]) >= 1


def test_athlete_saves_own_plan_only(client, athlete, coach):
    prof = client.get(f"{API}/ai-coach/profile", headers=athlete).json()
    assert prof["athlete_id"]
    r = _gen(client, athlete, kind="both", goal="lose")
    assert r["training"] and r["nutrition"]
    ok = client.post(f"{API}/ai-coach/save", json={"training": r["training"], "nutrition": r["nutrition"], "deactivate_old": True}, headers=athlete)
    assert ok.status_code == 200, ok.text
    mine = client.get(f"{API}/plans/nutrition", params={"active_only": True}, headers=athlete).json()
    assert [p["title"] for p in mine] == [r["nutrition"]["title"]]

    group = client.get(f"{API}/groups", headers=coach).json()[0]
    assert client.post(f"{API}/ai-coach/save", json={"group_id": group["id"], "nutrition": r["nutrition"]}, headers=athlete).status_code == 403


def test_claude_failure_falls_back(client, athlete, monkeypatch):
    monkeypatch.setattr(ai_coach, "is_configured", lambda: True)

    def boom(*a, **k):
        raise RuntimeError("down")

    monkeypatch.setattr(ai_coach, "_claude", boom)
    r = _gen(client, athlete, kind="nutrition", goal="gain")
    assert r["source"] == "builtin" and "недоступен" in r["notice"]


def test_minor_gets_gentle_plan(client, athlete):
    r = _gen(client, athlete, kind="both", goal="lose", sex="male", age=12, weight_kg=45, height_cm=150)
    adult = _gen(client, athlete, kind="nutrition", goal="lose", sex="male", age=30, weight_kg=45, height_cm=150)
    assert "подрост" in r["tips"][0]
    assert r["nutrition"]["protein"] <= 68 < adult["nutrition"]["protein"]
    weights = {e["weight"] for d in r["training"]["days"] for e in d["exercises"] if e["weight"]}
    assert weights <= {"лёгкий, под контролем тренера"}
