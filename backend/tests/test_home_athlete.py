from tests.conftest import API, email_code


def _register(client, email="home.new@test.app", **extra):
    body = {"full_name": "Домашний Тест", "email": email, "password": "secret1", "gender": "female", "goal": "Набрать форму", **extra}
    body.setdefault("email_code", email_code(client, email))
    return client.post(f"{API}/auth/register-home", json=body)


def test_register_and_train_at_home(client):
    r = _register(client)
    assert r.status_code == 201, r.text
    data = r.json()
    assert data["user"]["role"] == "home_athlete"
    h = {"Authorization": f"Bearer {data['access_token']}"}
    assert _register(client).status_code == 409  # same email twice

    # own athlete profile -> AI coach, plans, «Мой день»
    prof = client.get(f"{API}/ai-coach/profile", headers=h).json()
    assert prof["full_name"] == "Домашний Тест" and prof["sex"] == "female"
    plan = client.post(f"{API}/ai-coach/generate", json={"kind": "both", "goal": "lose", "equipment": "none"}, headers=h)
    assert plan.status_code == 200, plan.text
    saved = client.post(f"{API}/ai-coach/save", json={"training": plan.json()["training"], "nutrition": plan.json()["nutrition"]}, headers=h)
    assert saved.status_code == 200, saved.text
    assert len(client.get(f"{API}/plans/training", headers=h).json()) == 1
    # they can also write a plan by hand and edit it
    own = client.post(f"{API}/plans/nutrition", json={"athlete_id": prof["athlete_id"], "title": "Мой рацион", "calories": 1900}, headers=h)
    assert own.status_code == 201, own.text
    assert client.patch(f"{API}/plans/nutrition/{own.json()['id']}", json={"calories": 1800}, headers=h).json()["calories"] == 1800
    day = client.get(f"{API}/me/day", headers=h)
    assert day.status_code == 200, day.text
    from datetime import date
    log = client.put(f"{API}/me/day/log", json={"log_date": date.today().isoformat(), "water_ml": 500, "weight": 61.5}, headers=h)
    assert log.status_code in (200, 201), log.text
    assert client.get(f"{API}/ai-coach/profile", headers=h).json()["weight_kg"] == 61.5


def test_home_athletes_are_private_and_hidden(client, admin):
    a = {"Authorization": "Bearer " + _register(client, "home.a@test.app").json()["access_token"]}
    b = {"Authorization": "Bearer " + _register(client, "home.b@test.app").json()["access_token"]}
    a_id = client.get(f"{API}/ai-coach/profile", headers=a).json()["athlete_id"]
    # another home athlete cannot see A
    assert client.get(f"{API}/athletes/{a_id}", headers=b).status_code == 404
    assert client.get(f"{API}/ai-coach/profile", params={"athlete_id": a_id}, headers=b).status_code == 404
    assert client.get(f"{API}/athletes", headers=b).status_code == 403
    assert client.get(f"{API}/chat/contacts", headers=b).json() == []
    # the service space is not a club anywhere public or in the platform panel
    assert "grandfit-home" not in {c["slug"] for c in client.get(f"{API}/public/clubs").json()}
    assert client.get(f"{API}/public/clubs/grandfit-home").status_code == 404
    from tests.conftest import _login
    sup = _login(client, "super@grandfit.app")
    assert "grandfit-home" not in {c["slug"] for c in client.get(f"{API}/platform/clubs", headers=sup).json()}
    # they can buy in the marketplace but not sell
    assert client.post(f"{API}/me/products", json={"name": "Гантели", "category": "fitness", "price": 100, "stock": 1}, headers=a).status_code == 403
