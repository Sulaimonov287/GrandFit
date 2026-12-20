"""«Войти через Google»: token checks are Google's; here — what we do with a verified email."""

import pytest

from app.core.config import settings
from app.services import google_auth
from tests.conftest import API


@pytest.fixture
def google(monkeypatch):
    """Pretend Google verified the token and returned these claims."""
    claims = {}
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client.apps.googleusercontent.com")
    monkeypatch.setattr(google_auth, "verify_id_token", lambda token: dict(claims))
    return claims


def _login(client, credential="x" * 40):
    return client.post(f"{API}/auth/google", json={"credential": credential})


def test_providers_hide_google_until_configured(client, monkeypatch):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "")
    assert client.get(f"{API}/auth/providers").json()["google_client_id"] is None
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "abc.apps.googleusercontent.com")
    assert client.get(f"{API}/auth/providers").json()["google_client_id"] == "abc.apps.googleusercontent.com"


def test_not_configured_is_refused(client, monkeypatch):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "")
    r = _login(client)
    assert r.status_code == 401
    assert "не настроен" in r.json()["detail"]


def test_new_google_user_gets_a_home_account(client, google):
    google.update(email="New.Google@Gmail.com", email_verified=True, name="Новый Гугл")
    r = _login(client)
    assert r.status_code == 200, r.text
    user = r.json()["user"]
    assert user["email"] == "new.google@gmail.com"
    assert user["role"] == "home_athlete"
    assert user["full_name"] == "Новый Гугл"
    headers = {"Authorization": f"Bearer {r.json()['access_token']}"}
    assert client.get(f"{API}/auth/email", headers=headers).json()["verified"] is True
    # signing in again finds the same account
    again = _login(client)
    assert again.json()["user"]["id"] == user["id"]


def test_existing_club_member_signs_in_with_google(client, google):
    google.update(email="athlete@grandfit.app", email_verified=True, name="Whatever")
    r = _login(client)
    assert r.status_code == 200, r.text
    assert r.json()["user"]["role"] == "athlete"  # the club account, not a new one


def test_disabled_account_cannot_use_google(client, google, admin):
    r = client.post(f"{API}/staff", json={"full_name": "Отключённый Менеджер", "email": "off.google@test.app", "role": "manager", "password": "secret1"}, headers=admin)
    uid = r.json()["id"]
    assert client.patch(f"{API}/staff/{uid}", json={"is_active": False}, headers=admin).status_code == 200
    google.update(email="off.google@test.app", email_verified=True)
    r = _login(client)
    assert r.status_code == 403


def test_bad_token_is_refused(client, monkeypatch):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client.apps.googleusercontent.com")
    r = _login(client, "not-a-real-google-token-at-all-0123456789")
    assert r.status_code == 401
