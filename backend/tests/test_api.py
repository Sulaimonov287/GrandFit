from datetime import date, datetime, timedelta

from tests.conftest import API, email_code


def test_health(client):
    assert client.get("/health").json()["status"] == "ok"


def test_login_wrong_password(client):
    r = client.post(f"{API}/auth/login", data={"username": "admin@grandfit.app", "password": "nope"})
    assert r.status_code == 401


def test_me(client, admin):
    r = client.get(f"{API}/auth/me", headers=admin)
    assert r.status_code == 200
    assert r.json()["role"] == "club_admin"


def test_dashboard(client, admin):
    r = client.get(f"{API}/dashboard", headers=admin)
    assert r.status_code == 200
    data = r.json()
    assert data["kpi"]["athletes_active"] == 56
    assert len(data["attendance_chart"]) == 14


def _login_raw(client, email, password):
    return client.post(f"{API}/auth/login", data={"username": email, "password": password})


def test_club_registration_needs_platform_approval_and_isolation(client, superadmin):
    """A new club is an application: closed until the platform admin approves it; then isolated from other tenants."""
    r = client.post(
        f"{API}/auth/register-club",
        json={"club_name": "Новый клуб", "full_name": "Owner Two", "email": "owner2@test.app", "email_code": email_code(client, "owner2@test.app"), "password": "secret123",
              "city": "Душанбе", "sports": "Бокс", "message": "Хотим открыть зал"},
    )
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "pending" and "access_token" not in r.json()

    # cannot log in and the club is not offered to coaches while pending
    r = _login_raw(client, "owner2@test.app", "secret123")
    assert r.status_code == 403 and "на проверке" in r.json()["detail"]
    assert "Новый клуб" not in [c["name"] for c in client.get(f"{API}/public/clubs-directory").json()]

    # only the super admin sees and approves applications
    pending = client.get(f"{API}/platform/club-applications", params={"status": "pending"}, headers=superadmin).json()
    app_ = next(a for a in pending if a["club_name"] == "Новый клуб")
    assert app_["city"] == "Душанбе" and app_["owner_name"] == "Owner Two"
    assert client.get(f"{API}/platform/club-applications/pending-count", headers=superadmin).json()["count"] >= 1
    r = client.post(f"{API}/platform/club-applications/{app_['id']}/approve", headers=superadmin)
    assert r.status_code == 200 and r.json()["status"] == "approved"
    assert client.post(f"{API}/platform/club-applications/{app_['id']}/approve", headers=superadmin).status_code == 409

    r = _login_raw(client, "owner2@test.app", "secret123")
    assert r.status_code == 200, r.text
    other = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.get(f"{API}/athletes", headers=other).json() == []
    # cannot read a foreign athlete by id
    assert client.get(f"{API}/athletes/1", headers=other).status_code == 404
    # default branch is created
    assert len(client.get(f"{API}/branches", headers=other).json()) == 1


def test_club_application_rejected(client, superadmin, admin):
    client.post(f"{API}/auth/register-club", json={"club_name": "Сомнительный клуб", "full_name": "Some One", "email": "dubious@test.app", "email_code": email_code(client, "dubious@test.app"), "password": "secret123"})
    app_ = next(a for a in client.get(f"{API}/platform/club-applications", headers=superadmin).json() if a["club_name"] == "Сомнительный клуб")
    # a club admin is not a platform admin
    assert client.post(f"{API}/platform/club-applications/{app_['id']}/approve", headers=admin).status_code == 403
    r = client.post(f"{API}/platform/club-applications/{app_['id']}/reject", json={"reason": "Нет данных о клубе"}, headers=superadmin)
    assert r.json()["status"] == "rejected"
    r = _login_raw(client, "dubious@test.app", "secret123")
    assert r.status_code == 403 and "Нет данных о клубе" in r.json()["detail"]


def test_rbac_athlete_cannot_list_athletes(client, athlete):
    assert client.get(f"{API}/athletes", headers=athlete).status_code == 403
    assert client.get(f"{API}/finance/summary", headers=athlete).status_code == 403


def test_athlete_cabinet(client, athlete):
    r = client.get(f"{API}/me/athletes", headers=athlete)
    assert r.status_code == 200
    assert r.json()[0]["athlete"]["full_name"] == "Каримов Алишер"


def test_parent_sees_children(client, parent):
    r = client.get(f"{API}/me/athletes", headers=parent)
    assert r.status_code == 200
    assert len(r.json()) == 2


def test_subscription_flow_and_qr_checkin(client, admin):
    tariffs = client.get(f"{API}/tariffs", headers=admin).json()
    visits_tariff = next(t for t in tariffs if t["name"].startswith("Бокс"))
    r = client.post(
        f"{API}/athletes",
        json={"full_name": "Тестов Тест", "phone": "+992000"},
        headers=admin,
    )
    assert r.status_code == 201
    athlete = r.json()

    r = client.post(
        f"{API}/subscriptions",
        json={"athlete_id": athlete["id"], "tariff_id": visits_tariff["id"], "promo_code": "welcome10", "pay_amount": 100},
        headers=admin,
    )
    assert r.status_code == 201, r.text
    sub = r.json()
    assert sub["discount_percent"] == 10
    assert sub["debt"] == round(visits_tariff["price"] * 0.9 - 100, 2)
    visits_before = sub["visits_left"]

    # QR check-in (free visit, no session) writes off one visit
    r = client.post(f"{API}/attendance/scan", json={"qr_token": f"GF:{athlete['qr_token']}"}, headers=admin)
    assert r.status_code == 200
    assert r.json()["ok"] is True
    assert r.json()["visits_left"] == visits_before - 1

    # second scan the same day is rejected
    assert client.post(f"{API}/attendance/scan", json={"qr_token": athlete["qr_token"]}, headers=admin).json()["ok"] is False

    # freeze & unfreeze
    r = client.post(f"{API}/subscriptions/{sub['id']}/freeze", json={"days": 3}, headers=admin)
    assert r.status_code == 200 and r.json()["status"] == "frozen"
    r = client.post(f"{API}/subscriptions/{sub['id']}/unfreeze", headers=admin)
    assert r.json()["status"] == "active"
    assert r.json()["end_date"] == sub["end_date"]


def test_schedule_conflict(client, admin):
    halls = client.get(f"{API}/halls", headers=admin).json()
    hall = halls[0]
    start = datetime.combine(date.today() + timedelta(days=30), datetime.min.time()).replace(hour=12)
    body = {
        "title": "Тест",
        "hall_id": hall["id"],
        "start_at": start.isoformat(),
        "end_at": (start + timedelta(hours=1)).isoformat(),
    }
    assert client.post(f"{API}/sessions", json=body, headers=admin).status_code == 201
    body["start_at"] = (start + timedelta(minutes=30)).isoformat()
    body["end_at"] = (start + timedelta(minutes=90)).isoformat()
    r = client.post(f"{API}/sessions", json=body, headers=admin)
    assert r.status_code == 409
    assert r.json()["detail"]["conflicts"][0]["reason"] == "зал занят"


def test_attendance_returns_visit_when_unmarked(client, admin):
    groups = client.get(f"{API}/groups", headers=admin).json()
    group = next(g for g in groups if g["name"] == "Бокс Юниоры")
    detail = client.get(f"{API}/groups/{group['id']}", headers=admin).json()
    athlete_id = detail["members"][0]["athlete_id"]
    start = datetime.now().replace(microsecond=0, second=0) + timedelta(days=40)
    s = client.post(
        f"{API}/sessions?force=true",
        json={"title": "Доп", "group_id": group["id"], "start_at": start.isoformat(),
              "end_at": (start + timedelta(hours=1)).isoformat()},
        headers=admin,
    ).json()
    subs_before = client.get(f"{API}/athletes/{athlete_id}/subscriptions", headers=admin).json()
    client.post(f"{API}/attendance/sessions/{s['id']}", json={"items": [{"athlete_id": athlete_id, "status": "present"}]}, headers=admin)
    client.post(f"{API}/attendance/sessions/{s['id']}", json={"items": [{"athlete_id": athlete_id, "status": "absent"}]}, headers=admin)
    subs_after = client.get(f"{API}/athletes/{athlete_id}/subscriptions", headers=admin).json()
    assert [x["visits_left"] for x in subs_before] == [x["visits_left"] for x in subs_after]


def test_coach_cannot_mark_foreign_session(client, coach, admin):
    sessions = client.get(f"{API}/sessions", headers=admin).json()
    foreign = next(s for s in sessions if s["title"] == "Футбол U-12")
    r = client.post(f"{API}/attendance/sessions/{foreign['id']}", json={"items": []}, headers=coach)
    assert r.status_code == 403


def test_stats_dynamic_validation(client, admin):
    templates = client.get(f"{API}/stats/templates", headers=admin).json()
    combat = next(t for t in templates if t["sport_type"] == "combat")
    ok = client.post(
        f"{API}/stats/records",
        json={"athlete_id": 1, "template_id": combat["id"], "values": {"wins": "2", "belt": "Синий"}},
        headers=admin,
    )
    assert ok.status_code == 201 and ok.json()["values"]["wins"] == 2.0
    bad = client.post(
        f"{API}/stats/records",
        json={"athlete_id": 1, "template_id": combat["id"], "values": {"goals": 1}},
        headers=admin,
    )
    assert bad.status_code == 422
    lb = client.get(f"{API}/stats/leaderboard", params={"template_id": combat["id"], "metric": "wins"}, headers=admin)
    assert lb.status_code == 200 and len(lb.json()) > 0


def test_tournament_bracket(client, admin):
    t = client.post(f"{API}/tournaments", json={"name": "Тест-кубок", "format": "single_elimination"}, headers=admin).json()
    for n in ("A", "B", "C", "D", "E"):
        client.post(f"{API}/tournaments/{t['id']}/participants", json={"name": n}, headers=admin)
    t = client.post(f"{API}/tournaments/{t['id']}/generate", headers=admin).json()
    # 5 participants -> bracket of 8: 4 + 2 + 1 = 7 matches, 3 byes
    assert len(t["matches"]) == 7
    assert sum(m["is_bye"] for m in t["matches"]) == 3
    playable = next(m for m in t["matches"] if m["round"] == 1 and not m["is_bye"])
    r = client.put(f"{API}/tournaments/{t['id']}/matches/{playable['id']}", json={"score1": 2, "score2": 0}, headers=admin)
    assert r.status_code == 200 and r.json()["winner_id"] == playable["p1_id"]


def test_finance_and_export(client, admin):
    s = client.get(f"{API}/finance/summary", headers=admin).json()
    assert s["income"] > 0
    assert len(client.get(f"{API}/finance/monthly", headers=admin).json()) == 6
    assert client.get(f"{API}/finance/payroll", headers=admin).json()["total"] > 0
    xlsx = client.get(f"{API}/finance/export", params={"fmt": "xlsx"}, headers=admin)
    assert xlsx.status_code == 200 and xlsx.content[:2] == b"PK"
    pdf = client.get(f"{API}/finance/export", params={"fmt": "pdf", "report": "payroll"}, headers=admin)
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"


def test_super_admin(client, superadmin, admin):
    r = client.get(f"{API}/platform/analytics", headers=superadmin)
    assert r.status_code == 200 and r.json()["mrr"] > 0
    assert client.get(f"{API}/platform/analytics", headers=admin).status_code == 403


def test_public_page_and_trial(client):
    r = client.get(f"{API}/public/clubs/grandfit-arena")
    assert r.status_code == 200 and len(r.json()["directions"]) == 6
    r = client.post(f"{API}/public/clubs/grandfit-arena/trial", json={"full_name": "Гость", "phone": "+992 11111"})
    assert r.status_code == 201


def test_public_showcase(client):
    r = client.get(f"{API}/public/showcase")
    assert r.status_code == 200
    data = r.json()
    assert data["stats"]["athletes"] >= 56
    assert {d["name"] for d in data["disciplines"]} >= {"Бокс", "Баскетбол", "Йога"}
    assert len(data["top_athletes"]) == 4
    # privacy: only first name + initial are exposed publicly
    assert all(a["name"].endswith(".") for a in data["top_athletes"])
    assert data["featured_club"] == "grandfit-arena"
