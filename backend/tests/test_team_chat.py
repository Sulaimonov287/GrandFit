from tests.conftest import API, _login


def _token(headers):
    return headers["Authorization"].removeprefix("Bearer ")


def _group(client, admin, name):
    return next(g for g in client.get(f"{API}/groups", headers=admin).json() if g["name"] == name)


def _teammate(client, admin, email, group_name="Бокс Юниоры"):
    a = client.post(f"{API}/athletes", json={"full_name": "Одноклубник Тимур", "account": {"email": email, "password": "secret1"}}, headers=admin).json()
    g = _group(client, admin, group_name)
    assert client.post(f"{API}/groups/{g['id']}/members", json={"athlete_id": a["id"]}, headers=admin).status_code == 201
    r = client.post(f"{API}/auth/login", data={"username": email, "password": "secret1"})
    return {"Authorization": f"Bearer {r.json()['access_token']}"}, g


def test_direct_messages_with_teammates(client, admin, athlete):
    mate, _ = _teammate(client, admin, "mate1@test.app")
    mate_id = client.get(f"{API}/auth/me", headers=mate).json()["id"]
    contacts = client.get(f"{API}/chat/contacts", headers=athlete).json()
    assert mate_id in {c["id"] for c in contacts if c["role"] == "athlete"}
    assert next(c for c in contacts if c["id"] == mate_id)["subtitle"] == "Бокс Юниоры"

    t = client.post(f"{API}/chat/threads", json={"user_id": mate_id}, headers=athlete).json()
    assert t["kind"] == "direct" and t["peer"]["id"] == mate_id
    assert client.post(f"{API}/chat/threads/{t['id']}/messages", json={"body": "Привет, идёшь на тренировку?"}, headers=athlete).status_code == 201
    assert client.get(f"{API}/chat/unread", headers=mate).json()["total"] == 1

    # an athlete from another group is not a contact
    stranger, _ = _teammate(client, admin, "stranger@test.app", "Бокс Pro")
    stranger_id = client.get(f"{API}/auth/me", headers=stranger).json()["id"]
    assert client.post(f"{API}/chat/threads", json={"user_id": stranger_id}, headers=athlete).status_code == 403


def test_team_chat_members_messages_unread(client, admin, athlete, coach):
    mate, g = _teammate(client, admin, "mate2@test.app")
    tid = -g["id"]
    threads = client.get(f"{API}/chat/threads", headers=athlete).json()
    team = next(t for t in threads if t["id"] == tid)
    assert team["kind"] == "group" and team["title"] == "Бокс Юниоры" and team["peer"] is None
    members = client.get(f"{API}/chat/threads/{tid}/members", headers=athlete).json()
    roles = {m["role"] for m in members}
    assert {"coach", "athlete"} <= roles and len(members) == team["group"]["members"]

    r = client.post(f"{API}/chat/threads/{tid}/messages", json={"body": "Всем привет! Завтра сбор в 18:00"}, headers=coach)
    assert r.status_code == 201 and r.json()["sender_name"] == "Назаров Рустам" and r.json()["thread_id"] == tid
    before = client.get(f"{API}/chat/unread", headers=athlete).json()["threads"]
    assert before[str(tid)] >= 1
    msgs = client.get(f"{API}/chat/threads/{tid}/messages", headers=mate).json()
    assert msgs[-1]["body"].startswith("Всем привет")
    client.post(f"{API}/chat/threads/{tid}/read", headers=athlete)
    assert str(tid) not in client.get(f"{API}/chat/unread", headers=athlete).json()["threads"]
    # the coach sees that the team has read it
    assert client.get(f"{API}/chat/threads/{tid}/messages", headers=coach).json()[-1]["read_at"]
    # coach's own message does not count as unread for the coach
    assert str(tid) not in client.get(f"{API}/chat/unread", headers=coach).json()["threads"]


def test_team_chat_access(client, admin, athlete):
    parent = _login(client, "parent@grandfit.app")
    parent_teams = {t["id"] for t in client.get(f"{API}/chat/threads", headers=parent).json() if t["kind"] == "group"}
    assert parent_teams  # parents are in their children's team chats
    other = next(g for g in client.get(f"{API}/groups", headers=admin).json() if -g["id"] not in {t["id"] for t in client.get(f"{API}/chat/threads", headers=athlete).json()})
    assert client.get(f"{API}/chat/threads/{-other['id']}/messages", headers=athlete).status_code == 404
    assert client.post(f"{API}/chat/threads/{-other['id']}/messages", json={"body": "x"}, headers=athlete).status_code == 404


def test_team_chat_over_websocket(client, admin, athlete, coach):
    g = _group(client, admin, "Бокс Юниоры")
    tid = -g["id"]
    with client.websocket_connect(f"{API}/ws?token={_token(coach)}") as coach_ws:
        assert coach_ws.receive_json()["type"] == "hello"
        with client.websocket_connect(f"{API}/ws?token={_token(athlete)}") as athlete_ws:
            athlete_ws.receive_json()  # hello
            coach_ws.receive_json()  # presence
            athlete_ws.send_json({"type": "typing", "thread_id": tid})
            typing = coach_ws.receive_json()
            assert typing["type"] == "typing" and typing["thread_id"] == tid
            athlete_ws.send_json({"type": "message", "thread_id": tid, "body": "Я буду!", "client_id": "g1"})
            got = coach_ws.receive_json()
            assert got["message"]["thread_id"] == tid and got["message"]["sender_name"] == "Каримов Алишер"
            assert athlete_ws.receive_json()["client_id"] == "g1"
            coach_ws.send_json({"type": "read", "thread_id": tid})
            read = athlete_ws.receive_json()
            assert read == {"type": "read", "thread_id": tid, "user_id": read["user_id"]}
