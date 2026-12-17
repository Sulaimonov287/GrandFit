"""
Real email addresses only.

1. Instantly: the address must be well-formed and its domain must accept mail (DNS MX / A records).
   A made-up or misspelled domain is rejected with a hint ("Возможно, вы имели в виду gmail.com?").
2. Proof of ownership: a 6-digit code is emailed (like an SMS code). Registration finishes and an
   address counts as confirmed only after the code is typed in. Whether a particular mailbox exists
   cannot be learned in advance (Gmail & co. hide it on purpose) — the code is that proof.

Codes: valid 15 minutes, 5 tries, only an HMAC is stored, a new code no sooner than 60 s after the
previous one, at most 6 codes an hour per address and 20 an hour per IP.
"""

from __future__ import annotations

import difflib
import hashlib
import hmac
import secrets
from dataclasses import dataclass
from datetime import timedelta

from email_validator import EmailNotValidError, EmailUndeliverableError, validate_email
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.enums import EmailStatus
from app.models import EmailCode, User
from app.models.base import now_local
from app.services import email as mail

CODE_TTL = timedelta(minutes=15)
RESEND_AFTER = timedelta(seconds=60)
MAX_PER_HOUR = 6
MAX_PER_IP_HOUR = 20
MAX_ATTEMPTS = 5

POPULAR_DOMAINS = [
    "gmail.com", "mail.ru", "yandex.ru", "ya.ru", "inbox.ru", "list.ru", "bk.ru", "yahoo.com", "outlook.com",
    "hotmail.com", "icloud.com", "me.com", "live.com", "rambler.ru", "proton.me", "protonmail.com", "somon.tj",
]


class CodeError(Exception):
    def __init__(self, message: str, status: int = 400, retry_after: int | None = None):
        super().__init__(message)
        self.status = status
        self.retry_after = retry_after


@dataclass
class SentCode:
    email: str
    expires_in: int
    resend_in: int
    delivery: str  # sent | outbox (outbox only in local development without SMTP)


# ---------------------------------------------------------------- address check
def suggest_domain(domain: str) -> str | None:
    if domain in POPULAR_DOMAINS:
        return None
    match = difflib.get_close_matches(domain, POPULAR_DOMAINS, n=1, cutoff=0.75)
    return match[0] if match else None


def check_address(email: str) -> str:
    """Normalized address or CodeError with a clear reason. Checks the domain really receives mail."""
    raw = (email or "").strip()
    try:
        info = validate_email(raw, check_deliverability=False)
    except EmailNotValidError as exc:
        raise CodeError("Неверный формат email. Пример: name@gmail.com") from exc
    normalized = info.normalized.lower()
    local, _, domain = normalized.rpartition("@")
    hint = suggest_domain(domain)
    if hint:
        raise CodeError(f"Похоже на опечатку в адресе. Возможно, вы имели в виду {local}@{hint}?", status=422)
    if settings.EMAIL_DNS_CHECK:
        try:
            validate_email(normalized, check_deliverability=True, timeout=settings.EMAIL_DNS_TIMEOUT)
        except EmailUndeliverableError as exc:
            raise CodeError(f"Почты с доменом «{domain}» не существует — проверьте адрес", status=422) from exc
        except EmailNotValidError as exc:
            raise CodeError("Такой почты не существует — проверьте адрес", status=422) from exc
        except Exception:  # DNS itself unavailable: do not block people, the code step still proves the address
            pass
    return normalized


# ---------------------------------------------------------------- codes
def _hash(key: str, code: str) -> str:
    return hmac.new(settings.SECRET_KEY.encode(), f"{key}:{code}".encode(), hashlib.sha256).hexdigest()


def _key(user: User | None, email: str) -> str:
    return f"u{user.id}" if user else f"e{email}"


def mask(email: str) -> str:
    name, _, domain = email.partition("@")
    shown = name[:2] if len(name) > 3 else name[:1]
    return f"{shown}{'•' * min(6, max(2, len(name) - len(shown)))}@{domain}"


def _scope(user: User | None, email: str, purpose: str):
    if user is not None:
        return EmailCode.user_id == user.id
    return (EmailCode.user_id.is_(None)) & (EmailCode.email == email) & (EmailCode.purpose == purpose)


def last_sent_ago(db: Session, user: User | None, email: str = "", purpose: str = "register") -> float | None:
    """Seconds since the last code to this address (the resend pause is per address)."""
    scope = _scope(user, email, purpose)
    if user is not None and email:
        scope = scope & (EmailCode.email == email)
    last = db.scalar(select(func.max(EmailCode.created_at)).where(scope))
    return (now_local() - last).total_seconds() if last else None


def codes_enabled() -> bool:
    """Codes are required only where they can actually be delivered (SMTP set up, or the dev outbox)."""
    return mail.is_configured() or settings.DEBUG


def confirm_registration(db: Session, email: str, code: str | None):
    """Registration gate. Returns when the address was confirmed (None = unconfirmed).
    Without mail delivery the address is still checked (format, domain, typos) and the
    account confirms later from the profile."""
    if not codes_enabled():
        check_address(email)
        return None
    if not code:
        raise CodeError("Введите код из письма, которое мы отправили на вашу почту", status=422)
    check_code(db, None, code, email=email, purpose="register")
    return now_local()


def send_code(
    db: Session,
    user: User | None = None,
    *,
    purpose: str = "verify",
    email: str | None = None,
    ip: str | None = None,
) -> SentCode:
    """user=None: a code for a new registration (purpose "register"), keyed by the address."""
    if not mail.is_configured() and not settings.DEBUG:
        raise CodeError("Отправка писем на платформе ещё не подключена. Попробуйте позже.", status=503)
    target = check_address(email or (user.email if user else ""))
    now = now_local()

    ago = last_sent_ago(db, user, target, purpose)
    if ago is not None and ago < RESEND_AFTER.total_seconds():
        wait = int(RESEND_AFTER.total_seconds() - ago) + 1
        raise CodeError(f"Новый код можно запросить через {wait} с", status=429, retry_after=wait)
    hour_ago = now - timedelta(hours=1)
    per_target = db.scalar(select(func.count(EmailCode.id)).where(_scope(user, target, purpose), EmailCode.created_at >= hour_ago))
    if (per_target or 0) >= MAX_PER_HOUR:
        raise CodeError("Слишком много запросов кода. Попробуйте через час.", status=429, retry_after=3600)
    if ip:
        per_ip = db.scalar(select(func.count(EmailCode.id)).where(EmailCode.ip == ip, EmailCode.created_at >= hour_ago))
        if (per_ip or 0) >= MAX_PER_IP_HOUR:
            raise CodeError("Слишком много запросов с этого устройства. Попробуйте через час.", status=429, retry_after=3600)

    # only the latest code works
    db.execute(update(EmailCode).where(_scope(user, target, purpose), EmailCode.used_at.is_(None)).values(used_at=now))
    code = f"{secrets.randbelow(1_000_000):06d}"
    db.add(
        EmailCode(
            user_id=user.id if user else None,
            purpose=purpose,
            email=target,
            code_hash=_hash(_key(user, target), code),
            expires_at=now + CODE_TTL,
            created_at=now,
            ip=ip,
        )
    )
    db.commit()

    minutes = int(CODE_TTL.total_seconds() // 60)
    action = {"register": "завершить регистрацию", "change": "подтвердить новый адрес почты"}.get(purpose, "подтвердить почту")
    body = (
        f"Введите этот код в GrandFit, чтобы {action}.\n\n"
        f"Код действует {minutes} минут. Никому его не сообщайте — сотрудники GrandFit никогда его не спрашивают.\n\n"
        "Если вы не запрашивали код, просто проигнорируйте это письмо."
    )
    status, error = mail.send_now(target, f"{code} — код подтверждения GrandFit", f"Ваш код: {code}", body, kind="email_code")
    if status == EmailStatus.failed:
        text = (error or "").lower()
        if any(s in text for s in ("550", "551", "553", "recipient", "does not exist", "no such user", "user unknown")):
            raise CodeError("Такого почтового ящика не существует — проверьте адрес", status=422)
        raise CodeError("Не удалось отправить письмо. Попробуйте ещё раз через минуту.", status=502)
    return SentCode(
        email=mask(target),
        expires_in=int(CODE_TTL.total_seconds()),
        resend_in=int(RESEND_AFTER.total_seconds()),
        delivery="sent" if status == EmailStatus.sent else "outbox",
    )


def check_code(db: Session, user: User | None, code: str, *, email: str = "", purpose: str = "register") -> EmailCode:
    """Marks the code used and returns it, or raises CodeError. The caller commits."""
    code = "".join(ch for ch in (code or "") if ch.isdigit())
    email = (email or "").strip().lower()
    row = db.scalar(
        select(EmailCode).where(_scope(user, email, purpose), EmailCode.used_at.is_(None)).order_by(EmailCode.id.desc()).limit(1)
    )
    if row is None:
        raise CodeError("Сначала запросите код на почту")
    if row.expires_at < now_local():
        raise CodeError("Срок действия кода истёк — запросите новый")
    if row.attempts >= MAX_ATTEMPTS:
        raise CodeError("Слишком много неверных попыток — запросите новый код", status=429)
    if len(code) != 6 or not hmac.compare_digest(row.code_hash, _hash(_key(user, row.email), code)):
        row.attempts += 1
        db.commit()
        left = MAX_ATTEMPTS - row.attempts
        raise CodeError(f"Неверный код. Осталось попыток: {left}" if left else "Неверный код — запросите новый")
    row.used_at = now_local()
    return row
