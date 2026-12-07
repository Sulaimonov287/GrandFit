"""
Email delivery.

* Real SMTP when configured (Gmail: smtp.gmail.com:587 + App Password).
* Dev fallback: messages are written as .eml files to EMAIL_OUTBOX_DIR so they can be opened locally.
* Every attempt is recorded in EmailLog (sent / saved / failed).
* Sending happens in a background thread — API requests never wait for the SMTP server.
  For production scale move `deliver()` to a Celery task; the call sites stay the same.
"""

import html
import logging
import re
import smtplib
import ssl
import threading
from datetime import datetime
from email.message import EmailMessage
from email.utils import formataddr, make_msgid
from pathlib import Path

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.enums import EmailStatus
from app.models import EmailLog

log = logging.getLogger("grandfit.email")


def is_configured() -> bool:
    return bool(settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASSWORD)


def sender_email() -> str:
    return settings.SMTP_FROM_EMAIL or settings.SMTP_USER or "no-reply@grandfit.local"


def outbox_dir() -> Path:
    path = Path(settings.EMAIL_OUTBOX_DIR)
    if not path.is_absolute():
        path = Path(__file__).resolve().parents[2] / path
    path.mkdir(parents=True, exist_ok=True)
    return path


# ---------------------------------------------------------------- template
def render(title: str, body: str, *, club_name: str | None = None, cta_label: str | None = None, cta_path: str | None = None) -> tuple[str, str]:
    """Branded, client-safe (table layout + inline CSS) HTML email and its plain-text twin."""
    paragraphs = "".join(
        f'<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155">{html.escape(p).replace(chr(10), "<br>")}</p>'
        for p in re.split(r"\n{2,}", body.strip())
        if p.strip()
    )
    url = f"{settings.PUBLIC_URL.rstrip('/')}{cta_path}" if cta_path else None
    button = (
        f'<tr><td style="padding:8px 32px 28px"><a href="{html.escape(url)}" '
        f'style="display:inline-block;background:#111318;color:#ffffff;text-decoration:none;font-weight:700;'
        f'font-size:14px;padding:12px 22px;border-radius:10px">{html.escape(cta_label or "Открыть GrandFit")}</a></td></tr>'
        if url
        else ""
    )
    footer_club = f"{html.escape(club_name)} · " if club_name else ""
    html_doc = f"""<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f3f4f6;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:32px 12px">
<tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e5e7eb">
    <tr><td style="background:#111318;padding:20px 32px">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="width:32px;height:32px;background:#ffffff;border-radius:8px;text-align:center;font-weight:900;font-size:18px;color:#111318;line-height:32px">G</td>
        <td style="padding-left:10px;color:#ffffff;font-weight:800;font-size:17px;letter-spacing:-0.3px">GrandFit<span style="color:#E3B341">.</span></td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:28px 32px 6px">
      <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#111318">{html.escape(title)}</h1>
      {paragraphs}
    </td></tr>
    {button}
    <tr><td style="padding:18px 32px;border-top:1px solid #f1f5f9;font-size:12px;color:#94a3b8">
      {footer_club}Письмо отправлено через платформу GrandFit. Если вы не ожидали его — просто проигнорируйте.
    </td></tr>
  </table>
</td></tr></table></body></html>"""
    text = f"{title}\n\n{body.strip()}\n" + (f"\n{cta_label or 'Открыть'}: {url}\n" if url else "") + "\n— GrandFit"
    return html_doc, text


def _build(to: str, subject: str, html_doc: str, text: str) -> EmailMessage:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = formataddr((settings.SMTP_FROM_NAME, sender_email()))
    msg["To"] = to
    msg["Message-ID"] = make_msgid(domain=sender_email().split("@")[-1] or "grandfit.local")
    msg.set_content(text)
    msg.add_alternative(html_doc, subtype="html")
    return msg


def deliver(to: str, subject: str, html_doc: str, text: str) -> tuple[EmailStatus, str | None]:
    """Synchronous delivery. Returns (status, error)."""
    msg = _build(to, subject, html_doc, text)
    if not is_configured():
        safe = re.sub(r"[^\w.@-]", "_", to)
        path = outbox_dir() / f"{datetime.now():%Y%m%d-%H%M%S-%f}_{safe}.eml"
        path.write_bytes(bytes(msg))
        return EmailStatus.saved, None
    try:
        context = ssl.create_default_context()
        if settings.SMTP_PORT == 465:
            server = smtplib.SMTP_SSL(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20, context=context)
        else:
            server = smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20)
            if settings.SMTP_STARTTLS:
                server.starttls(context=context)
        with server:
            server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(msg)
        return EmailStatus.sent, None
    except smtplib.SMTPAuthenticationError:
        return EmailStatus.failed, "SMTP отклонил логин/пароль. Для Gmail нужен «Пароль приложения», а не обычный пароль."
    except Exception as exc:  # network / TLS / recipient errors
        return EmailStatus.failed, f"{type(exc).__name__}: {exc}"[:480]


def _record(club_id, broadcast_id, to, subject, kind, status, error) -> None:
    with SessionLocal() as db:
        db.add(EmailLog(club_id=club_id, broadcast_id=broadcast_id, to_email=to, subject=subject[:200], kind=kind, status=status, error=error))
        db.commit()


def send_now(to: str, subject: str, title: str, body: str, *, club_id: int | None = None, kind: str = "test", **tpl) -> tuple[EmailStatus, str | None]:
    html_doc, text = render(title, body, **tpl)
    status, error = deliver(to, subject, html_doc, text)
    _record(club_id, None, to, subject, kind, status, error)
    log.info("email[%s] %s -> %s %s", kind, to, status, error or "")
    return status, error


def queue(to: str, subject: str, title: str, body: str, *, club_id: int | None = None, broadcast_id: int | None = None, kind: str = "event", **tpl) -> None:
    """Fire-and-forget delivery in a background thread."""

    def run():
        html_doc, text = render(title, body, **tpl)
        status, error = deliver(to, subject, html_doc, text)
        try:
            _record(club_id, broadcast_id, to, subject, kind, status, error)
        except Exception:  # pragma: no cover
            log.exception("cannot write email log")
        log.info("email[%s] %s -> %s %s", kind, to, status, error or "")

    threading.Thread(target=run, daemon=True).start()


def events_enabled() -> bool:
    """Automatic event emails only go out through a real SMTP server (never spam the outbox in dev)."""
    return settings.EMAIL_EVENTS and is_configured()
