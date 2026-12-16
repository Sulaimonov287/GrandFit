"""
Web Push: notifications on phones and computers, even when the site is closed.

Works in Chrome / Edge / Firefox (Android, Windows, macOS) and on iPhone in GrandFit
added to the Home Screen (iOS 16.4+). Keys (VAPID) are generated once and kept in
PUSH_KEYS_FILE unless VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are set in the environment.
"""

from __future__ import annotations

import base64
import json
import logging
import threading
from collections.abc import Iterable
from datetime import datetime
from functools import lru_cache
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.models import PushSubscription

log = logging.getLogger("grandfit.push")


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _public_from_private(pem: str) -> str:
    key = serialization.load_pem_private_key(pem.encode(), password=None)
    raw = key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    return _b64url(raw)


@lru_cache
def keys() -> tuple[str, str]:
    """(public key for the browser, private key PEM)."""
    if settings.VAPID_PRIVATE_KEY:
        pem = settings.VAPID_PRIVATE_KEY.replace("\\n", "\n")
        return settings.VAPID_PUBLIC_KEY or _public_from_private(pem), pem
    path = Path(settings.PUSH_KEYS_FILE)
    if path.is_file():
        data = json.loads(path.read_text(encoding="utf-8"))
        return data["public_key"], data["private_key"]
    key = ec.generate_private_key(ec.SECP256R1())
    pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()).decode()
    pub = _public_from_private(pem)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"public_key": pub, "private_key": pem}), encoding="utf-8")
    log.info("generated new Web Push keys in %s", path)
    return pub, pem


def public_key() -> str:
    return keys()[0]


def users_with_push(db: Session, user_ids: Iterable[int]) -> set[int]:
    ids = list(set(user_ids))
    if not ids:
        return set()
    return set(db.scalars(select(PushSubscription.user_id).where(PushSubscription.user_id.in_(ids))).all())


def _deliver(subs: list[tuple[int, str, str, str]], payload: str) -> None:
    from py_vapid import Vapid
    from pywebpush import WebPushException, webpush

    vapid = Vapid.from_pem(keys()[1].encode())
    gone: list[int] = []
    ok: list[int] = []
    for sub_id, endpoint, p256dh, auth in subs:
        try:
            webpush(
                subscription_info={"endpoint": endpoint, "keys": {"p256dh": p256dh, "auth": auth}},
                data=payload,
                vapid_private_key=vapid,
                vapid_claims={"sub": settings.VAPID_SUBJECT},
                ttl=24 * 3600,
                timeout=10,
            )
            ok.append(sub_id)
        except WebPushException as exc:
            code = getattr(exc.response, "status_code", None)
            if code in (404, 410):  # the person turned notifications off / reinstalled
                gone.append(sub_id)
            else:
                log.warning("push failed (%s): %s", code, exc)
        except Exception as exc:  # pragma: no cover - network
            log.warning("push failed: %s", exc)
    if gone or ok:
        try:
            with SessionLocal() as db:
                if gone:
                    db.execute(delete(PushSubscription).where(PushSubscription.id.in_(gone)))
                if ok:
                    for s in db.scalars(select(PushSubscription).where(PushSubscription.id.in_(ok))):
                        s.last_success_at = datetime.now()
                db.commit()
        except Exception:  # pragma: no cover
            log.exception("cannot update push subscriptions")


def send(db: Session, user_ids: Iterable[int], title: str, body: str = "", *, url: str = "/", tag: str | None = None) -> int:
    """Queue a push to every device of these users. Returns the number of devices."""
    ids = list(set(user_ids))
    if not ids:
        return 0
    rows = db.execute(
        select(PushSubscription.id, PushSubscription.endpoint, PushSubscription.p256dh, PushSubscription.auth).where(
            PushSubscription.user_id.in_(ids)
        )
    ).all()
    if not rows:
        return 0
    payload = json.dumps({"title": title, "body": body[:300], "url": url, "tag": tag}, ensure_ascii=False)
    threading.Thread(target=_deliver, args=([tuple(r) for r in rows], payload), daemon=True).start()
    return len(rows)
