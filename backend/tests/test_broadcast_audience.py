"""Broadcast preview explains missing recipients; a coach added as staff gets a coach card."""

from tests.conftest import API


def _preview(client, headers, **audience):
    r = client.post(f"{API}/broadcasts/preview", json={"type": "roles", "roles": ["athlete"], **audience}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def test_preview_counts_athletes_without_account(client, admin):
    before = _preview(client, admin)
    r = client.post(f"{API}/athletes", json={"full_name": "Без Кабинета"}, headers=admin)
    assert r.status_code == 201, r.text
    after = _preview(client, admin)
    assert after["without_account"] == before["without_account"] + 1
    assert after["count"] == before["count"]  # cannot receive anything yet
    assert after["groups_total"] > 0
    assert _preview(client, admin, roles=["coach"])["without_account"] == 0
    assert client.delete(f"{API}/athletes/{r.json()['id']}", headers=admin).status_code == 204


def test_preview_by_groups_counts_only_those_groups(client, admin):
    group = client.get(f"{API}/groups", headers=admin).json()[0]
    r = client.post(f"{API}/athletes", json={"full_name": "В Группе Без Кабинета", "group_ids": [group["id"]]}, headers=admin)
    assert r.status_code == 201, r.text
    in_group = _preview(client, admin, type="groups", group_ids=[group["id"]])
    assert in_group["without_account"] >= 1
    assert _preview(client, admin, type="groups", group_ids=[])["without_account"] == 0
    assert client.delete(f"{API}/athletes/{r.json()['id']}", headers=admin).status_code == 204


def test_coach_staff_gets_coach_card_and_sees_why_zero(client, admin):
    r = client.post(
        f"{API}/staff",
        json={"full_name": "Тренер Через Сотрудников", "email": "staff.coach@test.app", "role": "coach", "password": "secret1"},
        headers=admin,
    )
    assert r.status_code == 201, r.text
    uid = r.json()["id"]
    coaches = client.get(f"{API}/coaches", headers=admin).json()
    assert any(c.get("user_id") == uid for c in coaches), "coach card must be created for a coach login"

    login = client.post(f"{API}/auth/login", data={"username": "staff.coach@test.app", "password": "secret1"})
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    p = _preview(client, headers)
    assert p["count"] == 0
    assert p["groups_total"] == 0  # leads no group yet — the page tells why
    assert p["coach_profile_missing"] is False

    # a manager promoted to coach gets a card too, and only once
    r = client.post(f"{API}/staff", json={"full_name": "Менеджер Станет Тренером", "email": "mgr.coach@test.app", "role": "manager", "password": "secret1"}, headers=admin)
    mid = r.json()["id"]
    assert client.patch(f"{API}/staff/{mid}", json={"role": "coach"}, headers=admin).status_code == 200
    assert client.patch(f"{API}/staff/{mid}", json={"full_name": "Тренер Повышенный"}, headers=admin).status_code == 200
    cards = [c for c in client.get(f"{API}/coaches", headers=admin).json() if c.get("user_id") == mid]
    assert len(cards) == 1
