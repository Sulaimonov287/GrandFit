"""
Notification service.

Every notification is stored in-app. Additional channels are pluggable:
Telegram is sent when TELEGRAM_BOT_TOKEN is configured and the user linked a chat id.
SMS (Twilio) / Email (SendGrid) / Push can be added as more `Channel` implementations
and later moved to a Celery queue without touching callers.
"""

import json
import logging
import threading
import urllib.request
from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import Athlete, Club, Notification, User
from app.services import email as mail
from app.services import push
from app.services.preferences import wants_email
from app.services.realtime import publish_after_commit

# where the "open" button in an event email leads
EMAIL_LINKS = {
    "coach_approved": ("/my-team", "Открыть мою команду"),
    "coach_application": ("/coaches", "Рассмотреть заявку"),
    "plan_assigned": ("/my-plans", "Посмотреть план"),
    "group_joined": ("/cabinet", "Моё расписание"),
    "subscription_expiring": ("/cabinet", "Мой абонемент"),
    "subscription_renewed": ("/cabinet", "Мой абонемент"),
    "absence": ("/cabinet", "Открыть кабинет"),
    "payment_success": ("/cabinet", "Мои абонементы"),
    "product_submitted": ("/shop", "Проверить товар"),
    "product_approved": ("/my-products", "Мои товары"),
    "product_rejected": ("/my-products", "Мои товары"),
    "product_sold": ("/my-products", "Мои товары"),
    "session_reminder": ("/schedule", "Открыть расписание"),
    "waitlist_promoted": ("/schedule", "Открыть расписание"),
}

log = logging.getLogger("grandfit.notify")


def _send_telegram(chat_id: str, text: str) -> None:
    url = f"https://api.telegram.org/bot{settings.TELEGRAM_BOT_TOKEN}/sendMessage"
    body = json.dumps({"chat_id": chat_id, "text": text, "parse_mode": "HTML"}).encode()
    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
    try:
        urllib.request.urlopen(req, timeout=5).close()  # noqa: S310
    except Exception as exc:  # pragma: no cover - network
        log.warning("Telegram send failed: %s", exc)


def notify(
    db: Session,
    *,
    club_id: int,
    title: str,
    body: str | None = None,
    kind: str = "info",
    user_ids: Iterable[int] = (),
    athlete: Athlete | None = None,
    email: bool = True,
) -> int:
    """Create notifications for users (and the athlete + their parents). Returns recipients count."""
    recipients: set[int] = set(user_ids)
    if athlete is not None:
        if athlete.user_id:
            recipients.add(athlete.user_id)
        recipients.update(p.id for p in athlete.parents)

    send_email = email and mail.events_enabled()
    club_name = db.scalar(select(Club.name).where(Club.id == club_id)) if send_email else None
    link, label = EMAIL_LINKS.get(kind, ("/", "Открыть GrandFit"))
    with_push = push.users_with_push(db, recipients)
    for uid in recipients:
        user = db.get(User, uid)
        if user is None:
            continue
        channels = ["in_app"]
        if send_email and wants_email(user, kind):
            channels.append("email")
            mail.queue(user.email, title, title, body or "", club_id=club_id, kind=kind, club_name=club_name, cta_label=label, cta_path=link)
        if settings.TELEGRAM_BOT_TOKEN and user.telegram_chat_id:
            channels.append("telegram")
            text = f"<b>{title}</b>\n{body or ''}"
            threading.Thread(target=_send_telegram, args=(user.telegram_chat_id, text), daemon=True).start()
        if uid in with_push and user.is_active:
            channels.append("push")
        db.add(
            Notification(
                club_id=club_id,
                user_id=uid,
                athlete_id=athlete.id if athlete else None,
                kind=kind,
                title=title,
                body=body,
                channels=channels,
            )
        )
    # live: the bell updates and a toast pops up in every open tab right after the commit
    publish_after_commit(
        db,
        recipients,
        {"type": "notification", "kind": kind, "title": title, "body": body or "", "url": link},
    )
    active = [uid for uid in with_push if (u := db.get(User, uid)) is not None and u.is_active]
    push.send(db, active, title, body or "", url=link, tag=kind)
    log.info("notify[%s] %s -> %d recipients", kind, title, len(recipients))
    return len(recipients)
