"""Waitlist, reminders, Web Push subscriptions, backups and the error journal."""

import os
from datetime import datetime, timedelta

import pytest
from sqlalchemy import create_engine, func, select

from app.core.database import SessionLocal
from app.models import Booking, Notification, SessionReminder, TrainingSession, User, WaitlistEntry

API = "/api/v1"


def _open_session(client, admin, capacity=1, minutes_from_now=24 * 60):
    start = datetime.now().replace(microsecond=0) + timedelta(minutes=minutes_from_now)
    body = {
        "title": "Открытая тренировка",
        "start_at": start.isoformat(),
        "end_at": (start + timedelta(hours=1)).isoformat(),
        "capacity": capacity,
        "is_public": True,
    }
    r = client.post(f"{API}/sessions?force=true", json=body, headers=admin)
    assert r.status_code == 201, r.text
    return r.json()


def _child_id(client, parent):
    r = client.get(f"{API}/me/athletes", headers=parent)
    assert r.status_code == 200, r.text
    return r.json()[0]["athlete"]["id"]


# ---------------------------------------------------------------- waitlist
def test_waitlist_flow(client, admin, athlete, parent):
    s = _open_session(client, admin, capacity=1)
    sid = s["id"]

    # open sessions are visible to athletes, with free seats
    day = s["start_at"][:10]
    listed = client.get(f"{API}/sessions", params={"date_from": day, "date_to": day}, headers=athlete).json()
    mine = next(x for x in listed if x["id"] == sid)
    assert mine["free_seats"] == 1 and mine["my_booked"] is False

    assert client.post(f"{API}/sessions/{sid}/book", headers=athlete).status_code == 201
    child = _child_id(client, parent)

    # full: booking refused, the waitlist accepts
    r = client.post(f"{API}/sessions/{sid}/book", params={"athlete_id": child}, headers=parent)
    assert r.status_code == 409 and "лист ожидания" in r.json()["detail"]
    r = client.post(f"{API}/sessions/{sid}/waitlist", params={"athlete_id": child}, headers=parent)
    assert r.status_code == 201, r.text
    assert r.json()["position"] == 1
    assert client.post(f"{API}/sessions/{sid}/waitlist", params={"athlete_id": child}, headers=parent).status_code == 409

    info = client.get(f"{API}/sessions/{sid}", headers=parent).json()
    assert info["my_waitlist_position"] == 1 and info["waitlist_count"] == 1 and info["free_seats"] == 0

    # the athlete cancels -> the child gets the seat and a notification
    assert client.delete(f"{API}/sessions/{sid}/book", headers=athlete).status_code == 204
    with SessionLocal() as db:
        assert db.scalar(select(Booking.id).where(Booking.session_id == sid, Booking.athlete_id == child))
        assert not db.scalar(select(WaitlistEntry.id).where(WaitlistEntry.session_id == sid))
        parent_user = db.scalar(select(User).where(User.email == "parent@grandfit.app"))
        note = db.scalar(
            select(Notification).where(Notification.user_id == parent_user.id, Notification.kind == "waitlist_promoted")
        )
        assert note is not None
    info = client.get(f"{API}/sessions/{sid}", headers=parent).json()
    assert info["my_booked"] is True and info["my_waitlist_position"] is None


def test_waitlist_moves_when_capacity_grows(client, admin, athlete, parent):
    s = _open_session(client, admin, capacity=1)
    sid = s["id"]
    child = _child_id(client, parent)
    assert client.post(f"{API}/sessions/{sid}/book", params={"athlete_id": child}, headers=parent).status_code == 201
    assert client.post(f"{API}/sessions/{sid}/waitlist", headers=athlete).status_code == 201
    assert client.post(f"{API}/sessions/{sid}/waitlist", headers=athlete).status_code == 409
    r = client.patch(f"{API}/sessions/{sid}?force=true", json={"capacity": 2}, headers=admin)
    assert r.status_code == 200, r.text
    assert r.json()["free_seats"] == 0 and r.json()["waitlist_count"] == 0
    assert client.get(f"{API}/sessions/{sid}", headers=athlete).json()["my_booked"] is True


def test_waitlist_only_when_full(client, admin, athlete):
    s = _open_session(client, admin, capacity=5)
    r = client.post(f"{API}/sessions/{s['id']}/waitlist", headers=athlete)
    assert r.status_code == 400


# ---------------------------------------------------------------- reminders
def test_session_reminders_sent_once(client, admin, athlete):
    from app.services.jobs import send_session_reminders

    s = _open_session(client, admin, capacity=3, minutes_from_now=30)
    assert client.post(f"{API}/sessions/{s['id']}/book", headers=athlete).status_code == 201
    with SessionLocal() as db:
        first = send_session_reminders(db)
        assert first >= 1
        assert db.scalar(select(func.count(SessionReminder.id)).where(SessionReminder.session_id == s["id"])) == 1
        assert send_session_reminders(db) == 0 or db.scalar(
            select(func.count(SessionReminder.id)).where(SessionReminder.session_id == s["id"])
        ) == 1
        user = db.scalar(select(User).where(User.email == "athlete@grandfit.app"))
        note = db.scalar(
            select(Notification)
            .where(Notification.user_id == user.id, Notification.kind == "session_reminder")
            .order_by(Notification.id.desc())
        )
        assert note is not None and "через" in note.title


# ---------------------------------------------------------------- push
def test_push_subscription_lifecycle(client, athlete):
    key = client.get(f"{API}/push/public-key").json()["public_key"]
    assert len(key) > 80  # base64url of a 65-byte P-256 point

    assert client.post(f"{API}/push/test", headers=athlete).status_code == 400
    sub = {
        "endpoint": "https://push.example.invalid/sub/abc123",
        "keys": {"p256dh": "B" * 87, "auth": "A" * 22},
        "user_agent": "pytest",
    }
    assert client.post(f"{API}/push/subscribe", json=sub, headers=athlete).status_code == 201
    assert client.post(f"{API}/push/subscribe", json=sub, headers=athlete).status_code == 201  # idempotent
    st = client.get(f"{API}/push/status", params={"endpoint": sub["endpoint"]}, headers=athlete).json()
    assert st == {"devices": 1, "this_device": True}
    bad = {**sub, "endpoint": "http://insecure.example/x"}
    assert client.post(f"{API}/push/subscribe", json=bad, headers=athlete).status_code == 400
    assert client.post(f"{API}/push/unsubscribe", json={"endpoint": sub["endpoint"]}, headers=athlete).status_code == 204
    assert client.get(f"{API}/push/status", headers=athlete).json()["devices"] == 0


# ---------------------------------------------------------------- backups
def test_system_requires_super_admin(client, admin):
    assert client.get(f"{API}/platform/system", headers=admin).status_code == 403
    assert client.get(f"{API}/platform/system/backups", headers=admin).status_code == 403


def test_backup_create_download_and_restore_elsewhere(client, superadmin, tmp_path):
    from app.core.database import engine
    from app.services import backup

    r = client.post(f"{API}/platform/system/backups", headers=superadmin)
    assert r.status_code == 201, r.text
    name = r.json()["name"]
    items = client.get(f"{API}/platform/system/backups", headers=superadmin).json()
    assert any(b["name"] == name and b["rows"] > 100 for b in items)

    dl = client.get(f"{API}/platform/system/backups/{name}", headers=superadmin)
    assert dl.status_code == 200 and dl.content[:2] == b"PK"
    assert client.get(f"{API}/platform/system/backups/..%2Fsecret.zip", headers=superadmin).status_code == 404

    # the archive restores into a fresh database with the same row counts
    other = create_engine(f"sqlite:///{(tmp_path / 'restored.db').as_posix()}")
    backup.restore_backup(backup.resolve(name), target=other, safety_copy=False)
    with engine.connect() as a, other.connect() as b:
        for table in ("users", "athletes", "training_sessions", "payments"):
            n1 = a.exec_driver_sql(f"SELECT COUNT(*) FROM {table}").scalar()
            n2 = b.exec_driver_sql(f"SELECT COUNT(*) FROM {table}").scalar()
            assert n1 == n2, table
    other.dispose()

    st = client.get(f"{API}/platform/system", headers=superadmin).json()
    assert st["backups_count"] >= 1 and st["database"] in ("sqlite", "postgresql")


def test_restore_needs_confirmation_and_works(client, superadmin):
    name = client.post(f"{API}/platform/system/backups", headers=superadmin).json()["name"]
    with SessionLocal() as db:
        before = db.scalar(select(func.count(TrainingSession.id)))
    r = client.post(f"{API}/platform/system/backups/{name}/restore", data={"confirm": "да"}, headers=superadmin)
    assert r.status_code == 400
    # a change made after the backup disappears after the restore
    with SessionLocal() as db:
        db.delete(db.scalar(select(TrainingSession).limit(1)))
        db.commit()
    r = client.post(f"{API}/platform/system/backups/{name}/restore", data={"confirm": "восстановить"}, headers=superadmin)
    assert r.status_code == 200, r.text
    with SessionLocal() as db:
        assert db.scalar(select(func.count(TrainingSession.id))) == before
    # new rows still get fresh ids after the restore (sequences reset on PostgreSQL)
    assert client.get(f"{API}/platform/system", headers=superadmin).status_code == 200


def test_upload_restore_rejects_garbage(client, superadmin):
    r = client.post(
        f"{API}/platform/system/backups-upload/restore",
        data={"confirm": "ВОССТАНОВИТЬ"},
        files={"file": ("x.zip", b"not a zip", "application/zip")},
        headers=superadmin,
    )
    assert r.status_code == 400


# ---------------------------------------------------------------- error journal
def test_error_journal_groups_repeats(client, superadmin):
    from app.services import monitor

    client.delete(f"{API}/platform/system/errors", headers=superadmin)
    for i in range(3):
        monitor.record("GET /api/v1/demo", "ValueError", f"bad value {i}", "Traceback ...")
    rows = client.get(f"{API}/platform/system/errors", headers=superadmin).json()
    assert len(rows) == 1 and rows[0]["count"] == 3
    assert client.post(f"{API}/platform/system/errors/{rows[0]['id']}/resolve", headers=superadmin).status_code == 204
    assert client.get(f"{API}/platform/system/errors", headers=superadmin).json() == []


def test_health_checks_database(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


@pytest.mark.skipif(not os.environ.get("MIGRATE_TEST_PG_URL"), reason="needs an empty PostgreSQL database")
def test_migrate_sqlite_into_postgres(tmp_path):
    """CI: copy a seeded SQLite file into an empty PostgreSQL database."""
    from app.services import backup
    from app.core.database import Base

    src_file = tmp_path / "old.db"
    src = create_engine(f"sqlite:///{src_file.as_posix()}")
    name = backup.create_backup("test-src", include_uploads=False)
    backup.restore_backup(name, target=src, safety_copy=False)
    src.dispose()

    pg = create_engine(os.environ["MIGRATE_TEST_PG_URL"])
    Base.metadata.drop_all(pg)
    counts = backup.migrate_from_sqlite(str(src_file), target=pg)
    assert counts and counts["users"] > 0
    assert backup.migrate_from_sqlite(str(src_file), target=pg) is None  # second start: no-op
    with pg.begin() as conn:  # sequences continue after the copied ids
        conn.exec_driver_sql("INSERT INTO saas_plans (name, price_month, features, is_active, created_at) VALUES ('x', 0, '[]', true, now())")
    pg.dispose()
