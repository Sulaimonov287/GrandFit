"""
Error monitoring.

Every server error is written to the error_events journal (the same error only bumps its
counter). Super admins see it in «Система» and get one alert (push + email) per
ERROR_ALERT_MINUTES, so a burst of errors does not flood them.
"""

from __future__ import annotations

import hashlib
import logging
import re
import threading
import time
import traceback as tb_mod
from datetime import datetime

from sqlalchemy import select

from app.core.config import settings

log = logging.getLogger("grandfit.monitor")

_local = threading.local()
_last_alert = 0.0
_alert_lock = threading.Lock()
STARTED_AT = datetime.now()


def _signature(source: str, error_type: str, message: str) -> str:
    normalized = re.sub(r"\d+", "N", message.splitlines()[0] if message else "")[:200]
    return hashlib.sha256(f"{source}|{error_type}|{normalized}".encode()).hexdigest()[:64]


def record(source: str, error_type: str, message: str, traceback: str | None = None) -> None:
    """Store an error. Never raises; never recurses into itself."""
    if getattr(_local, "busy", False):
        return
    _local.busy = True
    try:
        from app.core.database import SessionLocal
        from app.models import ErrorEvent

        sig = _signature(source, error_type, message)
        now = datetime.now()
        with SessionLocal() as db:
            ev = db.scalar(select(ErrorEvent).where(ErrorEvent.signature == sig))
            if ev is None:
                db.add(
                    ErrorEvent(
                        signature=sig,
                        source=source[:120],
                        error_type=error_type[:160],
                        message=message[:4000],
                        traceback=(traceback or "")[-20000:] or None,
                        first_seen=now,
                        last_seen=now,
                    )
                )
            else:
                ev.count += 1
                ev.last_seen = now
                ev.resolved = False
                if traceback:
                    ev.traceback = traceback[-20000:]
            db.commit()
        _maybe_alert(source, error_type, message)
    except Exception:  # pragma: no cover - the journal itself must never break requests
        pass
    finally:
        _local.busy = False


def record_exception(source: str, exc: BaseException) -> None:
    record(source, type(exc).__name__, str(exc) or type(exc).__name__, "".join(tb_mod.format_exception(exc)))


def _maybe_alert(source: str, error_type: str, message: str) -> None:
    global _last_alert
    window = settings.ERROR_ALERT_MINUTES * 60
    with _alert_lock:
        now = time.monotonic()
        if _last_alert and now - _last_alert < window:
            return
        _last_alert = now
    try:
        from app.core.database import SessionLocal
        from app.core.enums import Role
        from app.models import User
        from app.services import email as mail
        from app.services import push

        title = "GrandFit: ошибка на сервере"
        body = f"{error_type}: {message[:160]}\n{source}"
        with SessionLocal() as db:
            admins = db.scalars(select(User).where(User.role == Role.super_admin, User.is_active.is_(True))).all()
            push.send(db, [a.id for a in admins], title, body, url="/platform/system", tag="server-error")
            if mail.events_enabled():
                for a in admins:
                    mail.queue(
                        a.email,
                        title,
                        "На сервере произошла ошибка",
                        f"{body}\n\nСледующее письмо — не раньше чем через {settings.ERROR_ALERT_MINUTES} мин.",
                        kind="server_error",
                        cta_label="Открыть журнал ошибок",
                        cta_path="/platform/system",
                    )
    except Exception:  # pragma: no cover
        pass


class JournalHandler(logging.Handler):
    """Sends ERROR log records of the app (with or without a traceback) to the journal."""

    def __init__(self) -> None:
        super().__init__(level=logging.ERROR)

    def emit(self, record_: logging.LogRecord) -> None:
        if getattr(record_, "journaled", False) or record_.name.startswith(("grandfit.monitor", "sqlalchemy")):
            return
        try:
            if record_.exc_info and record_.exc_info[1] is not None:
                exc = record_.exc_info[1]
                trace = "".join(tb_mod.format_exception(*record_.exc_info))
                record(record_.name, type(exc).__name__, str(exc) or record_.getMessage(), trace)
            else:
                record(record_.name, "Error", record_.getMessage())
        except Exception:  # pragma: no cover
            pass


def install() -> None:
    root = logging.getLogger()
    if not any(isinstance(h, JournalHandler) for h in root.handlers):
        root.addHandler(JournalHandler())
