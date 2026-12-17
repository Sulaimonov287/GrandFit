from datetime import date, datetime, timedelta

from tests.conftest import API, _login, email_code


def _token(headers):
    return headers["Authorization"].split()[1]


def test_my_day_aggregates_everything(client, athlete):
    monday = date.today() - timedelta(days=date.today().weekday())
    r = client.get(f"{API}/me/day", params={"day": monday.isoformat()}, headers=athlete)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["athlete"]["full_name"] == "Каримов Алишер"
    assert data["workouts"] and data["workouts"][0]["day"]["title"] == "Техника + скорость"
    assert data["nutrition"][0]["calories"] == 2600
    assert len(data["sessions"]) >= 1  # Бокс Юниоры trains on Mondays


def test_daily_log_and_personal_events(client, athlete):
    today = date.today().isoformat()
    r = client.put(f"{API}/me/day/log", json={"log_date": today, "water_ml": 1250, "mood": 5, "completed": ["w:1:0"]}, headers=athlete)
    assert r.status_code == 200 and r.json()["water_ml"] == 1250
    assert client.get(f"{API}/me/day", headers=athlete).json()["log"]["completed"] == ["w:1:0"]

    start = datetime.combine(date.today(), datetime.min.time()).replace(hour=16)
    ev = client.post(
        f"{API}/me/events",
        json={"title": "Бассейн с друзьями", "category": "workout", "start_at": start.isoformat(), "end_at": (start + timedelta(hours=1)).isoformat()},
        headers=athlete,
    )
    assert ev.status_code == 201
    assert client.patch(f"{API}/me/events/{ev.json()['id']}", json={"done": True}, headers=athlete).json()["done"] is True
    assert len(client.get(f"{API}/me/logs", headers=athlete).json()) >= 14


def test_athlete_cannot_touch_foreign_athlete(client, athlete):
    assert client.get(f"{API}/me/day", params={"athlete_id": 5}, headers=athlete).status_code == 404


def test_plans_rbac_and_group_assign(client, admin, athlete):
    plans = client.get(f"{API}/plans/training", headers=athlete).json()
    assert len(plans) == 1
    coach_plan = plans[0]
    # athlete cannot edit a plan created by the coach
    assert client.patch(f"{API}/plans/training/{coach_plan['id']}", json={"title": "x"}, headers=athlete).status_code == 403
    # but can create a personal one
    me = client.get(f"{API}/me/athletes", headers=athlete).json()[0]["athlete"]
    own = client.post(f"{API}/plans/nutrition", json={"athlete_id": me["id"], "title": "Мой перекус", "meals": [{"name": "Полдник", "time": "16:30", "items": []}]}, headers=athlete)
    assert own.status_code == 201
    assert client.patch(f"{API}/plans/nutrition/{own.json()['id']}", json={"calories": 300}, headers=athlete).status_code == 200
    # coach/admin copies the program to the whole group
    groups = client.get(f"{API}/groups", headers=admin).json()
    g = next(x for x in groups if x["name"] == "Бокс Юниоры")
    r = client.post(f"{API}/plans/training/{coach_plan['id']}/assign-group", json={"group_id": g["id"]}, headers=admin)
    assert r.status_code == 200 and r.json()["created"] == g["members_count"] - 1


def test_my_groups_weekly_schedule(client, athlete):
    groups = client.get(f"{API}/me/groups", headers=athlete).json()
    assert groups[0]["name"] == "Бокс Юниоры"
    assert {s["day"] for s in groups[0]["slots"]} == {"Пн", "Ср", "Пт"}
    assert groups[0]["coach"]["user_id"] is not None


def test_group_join_notifies_athlete(client, admin):
    a = client.post(f"{API}/athletes", json={"full_name": "Новичков Нурик", "account": {"email": "nurik@test.app", "password": "secret1"}}, headers=admin).json()
    g = next(x for x in client.get(f"{API}/groups", headers=admin).json() if x["name"] == "Бокс Pro")
    assert client.post(f"{API}/groups/{g['id']}/members", json={"athlete_id": a["id"]}, headers=admin).status_code == 201
    r = client.post(f"{API}/auth/login", data={"username": "nurik@test.app", "password": "secret1"})
    nurik = {"Authorization": f"Bearer {r.json()['access_token']}"}
    notes = client.get(f"{API}/me/notifications", headers=nurik).json()
    assert notes[0]["kind"] == "group_joined" and "Пн" in notes[0]["body"]


def test_chat_contacts_and_rest(client, athlete, coach):
    contacts = client.get(f"{API}/chat/contacts", headers=athlete).json()
    coach_user = next(c for c in contacts if c["role"] == "coach")
    assert all(c["role"] in ("coach", "club_admin", "manager") for c in contacts)
    threads = client.get(f"{API}/chat/threads", headers=athlete).json()
    assert threads and threads[0]["peer"]["id"] == coach_user["id"]
    t = client.post(f"{API}/chat/threads", json={"user_id": coach_user["id"]}, headers=athlete).json()
    assert t["id"] == threads[0]["id"]  # same thread, no duplicates
    # the last seeded message is from the coach -> unread for the athlete
    assert client.get(f"{API}/chat/unread", headers=athlete).json()["total"] >= 1
    client.post(f"{API}/chat/threads/{t['id']}/read", headers=athlete)
    assert client.get(f"{API}/chat/unread", headers=athlete).json()["total"] == 0


def test_chat_forbidden_contact(client, athlete, superadmin, admin):
    # athlete cannot write to another athlete
    other = client.get(f"{API}/athletes", headers=admin).json()
    staff_ids = {u["id"] for u in client.get(f"{API}/staff", headers=admin).json()}
    me = client.get(f"{API}/auth/me", headers=athlete).json()
    parent = _login(client, "parent@grandfit.app")
    parent_id = client.get(f"{API}/auth/me", headers=parent).json()["id"]
    assert parent_id not in staff_ids and other
    r = client.post(f"{API}/chat/threads", json={"user_id": parent_id}, headers=athlete)
    assert r.status_code == 403
    assert me["role"] == "athlete"


def test_websocket_realtime_delivery(client, athlete, coach):
    t = client.get(f"{API}/chat/threads", headers=athlete).json()[0]
    with client.websocket_connect(f"{API}/ws?token={_token(coach)}") as coach_ws:
        assert coach_ws.receive_json()["type"] == "hello"
        with client.websocket_connect(f"{API}/ws?token={_token(athlete)}") as athlete_ws:
            hello = athlete_ws.receive_json()
            assert hello["type"] == "hello"
            assert coach_ws.receive_json() == {"type": "presence", "user_id": hello["user_id"], "online": True}

            athlete_ws.send_json({"type": "typing", "thread_id": t["id"]})
            assert coach_ws.receive_json()["type"] == "typing"

            athlete_ws.send_json({"type": "message", "thread_id": t["id"], "body": "Привет из WebSocket!", "client_id": "c1"})
            got = coach_ws.receive_json()
            assert got["type"] == "message" and got["message"]["body"] == "Привет из WebSocket!"
            echo = athlete_ws.receive_json()
            assert echo["client_id"] == "c1"

            coach_ws.send_json({"type": "read", "thread_id": t["id"]})
            assert athlete_ws.receive_json()["type"] == "read"

            athlete_ws.send_json({"type": "ping"})
            assert athlete_ws.receive_json() == {"type": "pong"}


def test_websocket_rejects_bad_token(client):
    import pytest
    from starlette.websockets import WebSocketDisconnect

    with pytest.raises(WebSocketDisconnect), client.websocket_connect(f"{API}/ws?token=bad") as ws:
        ws.receive_json()


def test_create_account_for_existing_athlete(client, admin):
    a = client.post(f"{API}/athletes", json={"full_name": "Без Кабинета"}, headers=admin).json()
    r = client.post(f"{API}/athletes/{a['id']}/account", json={"email": "nocab@test.app", "password": "secret1"}, headers=admin)
    assert r.status_code == 200 and r.json()["user_id"]
    login = client.post(f"{API}/auth/login", data={"username": "nocab@test.app", "password": "secret1"})
    assert login.json()["user"]["role"] == "athlete"
    assert client.post(f"{API}/athletes/{a['id']}/account", json={"email": "x@test.app", "password": "secret1"}, headers=admin).status_code == 409


def test_coach_application_flow(client, admin):
    clubs = client.get(f"{API}/public/clubs-directory").json()
    club = next(c for c in clubs if c["slug"] == "grandfit-arena")
    r = client.post(f"{API}/public/coach-applications", json={
        "club_slug": club["slug"], "full_name": "Новый Тренер", "email": "newcoach@test.app", "password": "secret1",
        "direction_id": club["directions"][0]["id"], "specialization": "Бокс", "experience_years": 3,
        "email_code": email_code(client, "newcoach@test.app"),
    })
    assert r.status_code == 201, r.text
    # cannot log in until approved
    login = client.post(f"{API}/auth/login", data={"username": "newcoach@test.app", "password": "secret1"})
    assert login.status_code == 403 and "рассмотрении" in login.json()["detail"]

    apps = client.get(f"{API}/coach-applications", params={"status": "pending"}, headers=admin).json()
    app_ = next(a for a in apps if a["user"]["email"] == "newcoach@test.app")
    ok = client.post(f"{API}/coach-applications/{app_['id']}/approve", json={"group_name": "Бокс · Новичок"}, headers=admin)
    assert ok.status_code == 200 and ok.json()["status"] == "approved" and ok.json()["group_id"]

    coach = {"Authorization": "Bearer " + client.post(f"{API}/auth/login", data={"username": "newcoach@test.app", "password": "secret1"}).json()["access_token"]}
    team = client.get(f"{API}/coach/team", headers=coach).json()
    assert [g["name"] for g in team["groups"]] == ["Бокс · Новичок"] and team["people"] == []

    # coach registers an athlete into his group and a parent for that athlete
    a = client.post(f"{API}/coach/team", json={"role": "athlete", "full_name": "Ученик Первый", "email": "pupil1@test.app",
                                                "password": "secret1", "group_id": team["groups"][0]["id"]}, headers=coach)
    assert a.status_code == 201 and a.json()["groups"] == ["Бокс · Новичок"]
    p = client.post(f"{API}/coach/team", json={"role": "parent", "full_name": "Родитель Ученика", "email": "pupilparent@test.app",
                                                "password": "secret1", "child_ids": [a.json()["athlete_id"]]}, headers=coach)
    assert p.status_code == 201 and p.json()["children"] == ["Ученик Первый"]

    pupil = client.post(f"{API}/auth/login", data={"username": "pupil1@test.app", "password": "secret1"}).json()
    assert pupil["user"]["role"] == "athlete"
    parent = client.post(f"{API}/auth/login", data={"username": "pupilparent@test.app", "password": "secret1"}).json()
    kids = client.get(f"{API}/me/athletes", headers={"Authorization": f"Bearer {parent['access_token']}"}).json()
    assert [k["athlete"]["full_name"] for k in kids] == ["Ученик Первый"]

    # coach sees only his own athletes and cannot add to a foreign group
    assert [x["full_name"] for x in client.get(f"{API}/athletes", headers=coach).json()] == ["Ученик Первый"]
    foreign = next(g for g in client.get(f"{API}/groups", headers=admin).json() if g["name"] == "Бокс Pro")
    bad = client.post(f"{API}/coach/team", json={"role": "athlete", "full_name": "Чужой", "email": "x1@test.app",
                                                  "password": "secret1", "group_id": foreign["id"]}, headers=coach)
    assert bad.status_code == 403


def test_coach_application_reject(client, admin):
    client.post(f"{API}/public/coach-applications", json={"club_slug": "grandfit-arena", "full_name": "Отказной Тренер",
                                                          "email": "rejected@test.app", "password": "secret1",
                                                          "email_code": email_code(client, "rejected@test.app")})
    app_ = next(a for a in client.get(f"{API}/coach-applications", headers=admin).json() if a["user"]["email"] == "rejected@test.app")
    client.post(f"{API}/coach-applications/{app_['id']}/reject", json={"reason": "Нет вакансий"}, headers=admin)
    r = client.post(f"{API}/auth/login", data={"username": "rejected@test.app", "password": "secret1"})
    assert r.status_code == 403 and "Нет вакансий" in r.json()["detail"]
    assert client.post(f"{API}/coach-applications/{app_['id']}/approve", json={}, headers=admin).status_code == 409


def test_broadcast_in_app_and_email_outbox(client, admin, athlete):
    import time
    from pathlib import Path

    preview = client.post(f"{API}/broadcasts/preview", json={"type": "roles", "roles": ["athlete"]}, headers=admin).json()
    assert preview["count"] >= 2 and preview["with_email"] >= 1
    r = client.post(f"{API}/broadcasts", json={
        "subject": "Тренировки в праздник", "body": "В пятницу зал работает до 18:00.",
        "audience": {"type": "roles", "roles": ["athlete"]}, "channels": ["in_app", "email"],
    }, headers=admin)
    assert r.status_code == 201, r.text
    b = r.json()
    assert b["recipients_count"] == preview["count"] and b["emails_queued"] >= 1
    # the athlete sees it in-app
    notes = client.get(f"{API}/me/notifications", headers=athlete).json()
    assert any(n["title"] == "Тренировки в праздник" for n in notes)
    # without SMTP the emails land in the outbox as real .eml files
    for _ in range(50):
        logs = client.get(f"{API}/mail/logs", headers=admin).json()
        if sum(1 for l in logs if l["kind"] == "broadcast") >= b["emails_queued"]:
            break
        time.sleep(0.1)
    assert all(l["status"] == "saved" for l in logs if l["kind"] == "broadcast")
    eml = sorted(Path(__file__).resolve().parents[1].joinpath("test_outbox").glob("*.eml"))[-1].read_bytes()
    assert b"Subject:" in eml and b"text/html" in eml


def test_coach_broadcast_limited_to_own_people(client, coach, admin):
    assert client.post(f"{API}/broadcasts/preview", json={"type": "all"}, headers=coach).status_code == 403
    mine = client.post(f"{API}/broadcasts/preview", json={"type": "roles", "roles": ["athlete", "parent"]}, headers=coach).json()
    everyone = client.post(f"{API}/broadcasts/preview", json={"type": "roles", "roles": ["athlete", "parent"]}, headers=admin).json()
    assert 0 < mine["count"] < everyone["count"]


def test_mail_test_endpoint_saves_without_smtp(client, admin, coach):
    r = client.post(f"{API}/mail/test", json={"to": "someone@example.com"}, headers=admin).json()
    assert r == {"status": "saved", "error": None, "configured": False}
    assert client.get(f"{API}/mail/status", headers=admin).json()["configured"] is False
    assert client.get(f"{API}/mail/status", headers=coach).status_code == 403
