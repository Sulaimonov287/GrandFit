"""Real email only: address check, code at registration, confirming / changing the address, prefs."""

import pytest

from app.core.config import settings
from app.core.database import SessionLocal
from app.models import User
from tests.conftest import API, email_code


def test_typo_and_bad_format_rejected(client):
    r = client.post(f"{API}/auth/register/check-email", json={"email": "ali@gmial.com"})
    assert r.status_code == 422 and "gmail.com" in r.json()["detail"]
    r = client.post(f"{API}/auth/register/check-email", json={"email": "not-an-email"})
    assert r.status_code == 400
    r = client.post(f"{API}/auth/register/check-email", json={"email": "admin@grandfit.app"})
    assert r.status_code == 409


def test_domain_without_mail_rejected(client, monkeypatch):
    from email_validator import EmailUndeliverableError

    import app.services.verification as v

    monkeypatch.setattr(settings, "EMAIL_DNS_CHECK", True)

    def fake_validate(email, check_deliverability=False, **kw):
        if check_deliverability:
            raise EmailUndeliverableError("The domain name does not exist.")
        return type("I", (), {"normalized": email})()

    monkeypatch.setattr(v, "validate_email", fake_validate)
    r = client.post(f"{API}/auth/register/send-code", json={"email": "someone@no-such-domain-xyz.tj"})
    assert r.status_code == 422 and "не существует" in r.json()["detail"]


def test_registration_needs_the_code(client):
    email = "real.person@test.app"
    body = {"full_name": "Настоящий Человек", "email": email, "password": "secret1"}
    # without a code / with a wrong code there is no account
    assert client.post(f"{API}/auth/register-home", json={**body, "email_code": "123456"}).status_code == 400
    code = email_code(client, email)
    # resend is rate limited
    r = client.post(f"{API}/auth/register/send-code", json={"email": email})
    assert r.status_code == 429 and r.headers.get("retry-after")
    bad = "000000" if code != "000000" else "111111"
    r = client.post(f"{API}/auth/register-home", json={**body, "email_code": bad})
    assert r.status_code == 400 and "Осталось попыток" in r.json()["detail"]
    r = client.post(f"{API}/auth/register-home", json={**body, "email_code": code})
    assert r.status_code == 201, r.text
    assert r.json()["user"]["email_verified"] is True
    # the code is single-use
    assert client.post(f"{API}/auth/register-home", json={**body, "email": "x" + email, "email_code": code}).status_code == 400
    # no code at all
    r = client.post(f"{API}/auth/register-home", json={**body, "email": "y" + email})
    assert r.status_code == 422 and "код" in r.json()["detail"]


def test_without_mail_delivery_registration_still_works_unconfirmed(client, monkeypatch):
    """Production before SMTP is set up: no code can be delivered, so none is demanded —
    the address is still checked and the account stays unconfirmed (no emails to it)."""
    import app.services.verification as v

    monkeypatch.setattr(settings, "DEBUG", False)
    monkeypatch.setattr(v.mail, "is_configured", lambda: False)
    assert client.get(f"{API}/auth/register/config").json() == {"email_code_required": False}
    assert client.post(f"{API}/auth/register/send-code", json={"email": "nosmtp@test.app"}).status_code == 503
    body = {"full_name": "Без Почты", "password": "secret1"}
    assert client.post(f"{API}/auth/register-home", json={**body, "email": "nosmtp@gmial.com"}).status_code == 422
    r = client.post(f"{API}/auth/register-home", json={**body, "email": "nosmtp@test.app"})
    assert r.status_code == 201, r.text
    assert r.json()["user"]["email_verified"] is False


def test_confirm_existing_account_and_change_email(client):
    # an account created by staff starts unconfirmed
    with SessionLocal() as db:
        u = db.query(User).filter(User.email == "coach@grandfit.app").one()
        u.email_verified_at = None
        db.commit()
    tok = client.post(f"{API}/auth/login", data={"username": "coach@grandfit.app", "password": "demo1234"}).json()["access_token"]
    h = {"Authorization": f"Bearer {tok}"}
    st = client.get(f"{API}/auth/email", headers=h).json()
    assert st["verified"] is False and "@" in st["masked"]
    code = email_code(client, "coach@grandfit.app", "/auth/email/send-code", h)
    r = client.post(f"{API}/auth/email/verify", json={"code": code}, headers=h)
    assert r.status_code == 200 and r.json()["email_verified"] is True

    # change: wrong password refused, then a code goes to the NEW address
    assert client.post(f"{API}/auth/email/change", json={"new_email": "coach.new@test.app", "password": "nope"}, headers=h).status_code == 400
    r = client.post(f"{API}/auth/email/change", json={"new_email": "coach.new@test.app", "password": "demo1234"}, headers=h)
    assert r.status_code == 200, r.text
    import os
    from email import message_from_bytes, policy
    from pathlib import Path

    files = sorted(Path(os.environ["EMAIL_OUTBOX_DIR"]).glob("*_coach.new@test.app.eml"))
    new_code = str(message_from_bytes(files[-1].read_bytes(), policy=policy.default)["subject"]).split(" ")[0]
    r = client.post(f"{API}/auth/email/verify", json={"code": new_code}, headers=h)
    assert r.status_code == 200 and r.json()["email"] == "coach.new@test.app"
    # put it back for other tests
    with SessionLocal() as db:
        u = db.query(User).filter(User.email == "coach.new@test.app").one()
        u.email = "coach@grandfit.app"
        db.commit()


def test_email_prefs_and_who_gets_email(client, athlete):
    from app.services.preferences import wants_email

    r = client.get(f"{API}/auth/notification-prefs", headers=athlete).json()
    keys = {c["key"]: c["email"] for c in r["categories"]}
    assert keys["reminders"] is False and keys["schedule"] is True
    r = client.put(f"{API}/auth/notification-prefs", json={"email": {"reminders": True, "chat": False, "bogus": True}}, headers=athlete)
    keys = {c["key"]: c["email"] for c in r.json()["categories"]}
    assert keys["reminders"] is True and keys["chat"] is False and "bogus" not in keys
    with SessionLocal() as db:
        u = db.query(User).filter(User.email == "athlete@grandfit.app").one()
        assert wants_email(u, "session_reminder") and not wants_email(u, "chat")
        u.email_verified_at = None  # unconfirmed address: never emailed
        assert not wants_email(u, "subscription_expiring")
        db.rollback()


@pytest.mark.parametrize("domain,hint", [("gmail.con", "gmail.com"), ("mail.r", "mail.ru"), ("yandex.ri", "yandex.ru")])
def test_domain_hints(domain, hint):
    from app.services.verification import suggest_domain

    assert suggest_domain(domain) == hint
    assert suggest_domain("company-gym.tj") is None
