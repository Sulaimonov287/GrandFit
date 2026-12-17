from tests.conftest import API, _login, email_code


def _super(client):
    return _login(client, "super@grandfit.app")


def test_super_manages_users_everywhere(client, admin):
    sup = _super(client)
    users = client.get(f"{API}/platform/users", headers=sup).json()
    assert {u["role"] for u in users} >= {"super_admin", "club_admin", "coach"}
    club_id = next(u for u in users if u["role"] == "club_admin")["club_id"]

    r = client.post(f"{API}/platform/users", json={"email": "mgr.su@test.app", "full_name": "Менеджер Тест", "role": "manager", "club_id": club_id, "password": "secret1"}, headers=sup)
    assert r.status_code == 201 and r.json()["club_name"]
    uid = r.json()["id"]
    assert client.post(f"{API}/platform/users", json={"email": "x@test.app", "full_name": "Без клуба", "role": "coach", "password": "secret1"}, headers=sup).status_code == 400
    # change role and password, then the user logs in with the new password
    assert client.patch(f"{API}/platform/users/{uid}", json={"role": "coach", "password": "newpass1"}, headers=sup).json()["role"] == "coach"
    assert client.post(f"{API}/auth/login", data={"username": "mgr.su@test.app", "password": "newpass1"}).status_code == 200
    assert client.delete(f"{API}/platform/users/{uid}", headers=sup).status_code == 204
    assert client.post(f"{API}/auth/login", data={"username": "mgr.su@test.app", "password": "newpass1"}).status_code == 401

    me = client.get(f"{API}/auth/me", headers=sup).json()
    assert client.delete(f"{API}/platform/users/{me['id']}", headers=sup).status_code == 400
    assert client.get(f"{API}/platform/users", headers=admin).status_code == 403


def test_super_deletes_club_and_plan(client):
    sup = _super(client)
    plan = client.post(f"{API}/platform/plans", json={"name": "Временный", "price_month": 5}, headers=sup).json()
    r = client.post(f"{API}/auth/register-club", json={"club_name": "Удаляемый клуб", "full_name": "Владелец Временный", "email": "tmp.owner@test.app", "email_code": email_code(client, "tmp.owner@test.app"), "password": "secret1"})
    assert r.status_code in (200, 201), r.text
    club = next(c for c in client.get(f"{API}/platform/clubs", headers=sup).json() if c["name"] == "Удаляемый клуб")
    client.patch(f"{API}/platform/clubs/{club['id']}", json={"plan_id": plan["id"]}, headers=sup)
    app_ = next(a for a in client.get(f"{API}/platform/club-applications", headers=sup).json() if a["club_id"] == club["id"])
    assert client.post(f"{API}/platform/club-applications/{app_['id']}/approve", headers=sup).status_code == 200
    owner = {"Authorization": "Bearer " + client.post(f"{API}/auth/login", data={"username": "tmp.owner@test.app", "password": "secret1"}).json()["access_token"]}
    # fill the club with data that must disappear together with it
    a = client.post(f"{API}/athletes", json={"full_name": "Спортсмен Временный", "account": {"email": "tmp.ath@test.app", "email_code": email_code(client, "tmp.ath@test.app"), "password": "secret1"}}, headers=owner)
    assert a.status_code == 201, a.text
    d = client.post(f"{API}/directions", json={"name": "Бокс"}, headers=owner)
    assert d.status_code == 201, d.text
    g = client.post(f"{API}/groups", json={"name": "Группа Временная", "direction_id": d.json()["id"]}, headers=owner)
    assert g.status_code == 201, g.text
    client.post(f"{API}/groups/{g.json()['id']}/members", json={"athlete_id": a.json()["id"]}, headers=owner)

    assert client.delete(f"{API}/platform/plans/{plan['id']}", headers=sup).status_code == 204
    club = next(c for c in client.get(f"{API}/platform/clubs", headers=sup).json() if c["id"] == club["id"])
    assert club["plan_id"] is None

    assert client.delete(f"{API}/platform/clubs/{club['id']}", headers=sup).status_code == 204
    assert club["id"] not in {c["id"] for c in client.get(f"{API}/platform/clubs", headers=sup).json()}
    assert not [u for u in client.get(f"{API}/platform/users", params={"q": "tmp."}, headers=sup).json()]
    assert client.post(f"{API}/auth/login", data={"username": "tmp.owner@test.app", "password": "secret1"}).status_code == 401


def test_owner_deletes_staff(client, admin):
    r = client.post(f"{API}/staff", json={"full_name": "Менеджер Удаляемый", "email": "staff.del@test.app", "role": "manager", "password": "secret1"}, headers=admin)
    sid = r.json()["id"]
    assert client.delete(f"{API}/staff/{sid}", headers=admin).status_code == 204
    assert sid not in {u["id"] for u in client.get(f"{API}/staff", headers=admin).json()}
    me = client.get(f"{API}/auth/me", headers=admin).json()
    assert client.delete(f"{API}/staff/{me['id']}", headers=admin).status_code == 400
