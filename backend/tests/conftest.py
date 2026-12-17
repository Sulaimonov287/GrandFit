import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
# CI also runs the suite against PostgreSQL: TEST_DATABASE_URL=postgresql+psycopg://...
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL") or f"sqlite:///{ROOT / 'test.db'}"
os.environ["SCHEDULER_INTERVAL_SECONDS"] = "999999"
os.environ["REMINDER_INTERVAL_SECONDS"] = "0"
os.environ["EMAIL_DNS_CHECK"] = "0"  # no DNS lookups in tests (tests monkeypatch it where needed)
os.environ["BACKUP_HOUR"] = "24"  # no automatic daily backup during tests
os.environ["BACKUP_DIR"] = str(ROOT / "test_backups")
os.environ["PUSH_KEYS_FILE"] = str(ROOT / "test_backups" / "vapid.json")
os.environ["EMAIL_OUTBOX_DIR"] = str(ROOT / "test_outbox")
os.environ["UPLOAD_DIR"] = str(ROOT / "test_uploads")
os.environ["SMTP_HOST"] = ""

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import seed  # noqa: E402
from app.main import app  # noqa: E402

API = "/api/v1"


@pytest.fixture(scope="session")
def client():
    seed.main()
    with TestClient(app) as c:
        yield c


def _login(client, email: str) -> dict:
    r = client.post(f"{API}/auth/login", data={"username": email, "password": "demo1234"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture(scope="session")
def admin(client):
    return _login(client, "admin@grandfit.app")


@pytest.fixture(scope="session")
def coach(client):
    return _login(client, "coach@grandfit.app")


@pytest.fixture(scope="session")
def athlete(client):
    return _login(client, "athlete@grandfit.app")


@pytest.fixture(scope="session")
def parent(client):
    return _login(client, "parent@grandfit.app")


@pytest.fixture(scope="session")
def superadmin(client):
    return _login(client, "super@grandfit.app")


def email_code(client, email: str, path: str = "/auth/register/send-code", headers: dict | None = None) -> str:
    """Request a code like the app does and read it from the letter (outbox in tests, no SMTP)."""
    import time
    from email import message_from_bytes, policy
    from pathlib import Path

    r = client.post(f"{API}{path}", json={"email": email}, headers=headers)
    if r.status_code != 200:  # e.g. the address is taken: the registration call itself reports it
        return "000000"
    safe = "".join(ch if (ch.isalnum() or ch in "._@-") else "_" for ch in email)
    for _ in range(20):
        files = sorted(Path(os.environ["EMAIL_OUTBOX_DIR"]).glob(f"*_{safe}.eml"))
        if files:
            msg = message_from_bytes(files[-1].read_bytes(), policy=policy.default)
            return str(msg["subject"]).split(" ")[0]
        time.sleep(0.05)
    raise AssertionError("no code letter for " + email)
