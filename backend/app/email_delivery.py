"""Email delivery for contact inquiries.

Preferred path is Resend HTTPS (``RESEND_API_KEY``): Render free-plan
services have no outbound SMTP egress (Errno 101 verified live on
shield/cortex), while HTTPS works everywhere. Falls back to Gmail SMTP
(``GMAIL_SMTP_*`` env — the one shared mailbox, verified live) on paid
plans/local dev. Sandbox Resend delivers only to the account owner's
address (CONTACT_INBOX).
"""
from __future__ import annotations

import json
import os
import smtplib
import ssl
import urllib.error
import urllib.request
from email.message import EmailMessage


class EmailDeliveryError(RuntimeError):
    pass


def _send_via_resend(to_email: str, subject: str, body: str, *, reply_to: str, api_key: str) -> None:
    payload = {
        "from": os.environ.get("RESEND_FROM", "onboarding@resend.dev").strip(),
        "to": [to_email],
        "subject": subject,
        "text": body,
    }
    if reply_to:
        payload["reply_to"] = reply_to
    req = urllib.request.Request(
        "https://api.resend.com/emails",
        data=json.dumps(payload).encode(),
        method="POST",
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "User-Agent": "xibalba-contact-relay/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            resp.read()
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:200]
        raise EmailDeliveryError(f"Resend delivery failed (HTTP {exc.code}): {detail}") from exc
    except (OSError, urllib.error.URLError) as exc:
        raise EmailDeliveryError(f"Resend delivery failed: {exc}") from exc


def send_email(to_email: str, subject: str, body: str, *, reply_to: str = "") -> None:
    api_key = os.environ.get("RESEND_API_KEY", "").strip()
    if api_key:
        _send_via_resend(to_email, subject, body, reply_to=reply_to, api_key=api_key)
        return
    host = os.environ.get("GMAIL_SMTP_HOST", "smtp.gmail.com").strip()
    username = os.environ.get("GMAIL_SMTP_USERNAME", "").strip()
    password = os.environ.get("GMAIL_SMTP_PASSWORD", "")
    sender = os.environ.get("GMAIL_SMTP_FROM", username).strip()
    if not username or not password or not sender:
        raise EmailDeliveryError("GMAIL_SMTP_USERNAME/PASSWORD/FROM are required")
    try:
        port = int(os.environ.get("GMAIL_SMTP_PORT", "587"))
    except ValueError as exc:
        raise EmailDeliveryError("GMAIL_SMTP_PORT must be an integer") from exc

    message = EmailMessage()
    message["From"] = sender
    message["To"] = to_email
    if reply_to:
        message["Reply-To"] = reply_to
    message["Subject"] = subject
    message.set_content(body)
    try:
        context = ssl.create_default_context()
        with smtplib.SMTP(host, port, timeout=15) as client:
            client.ehlo()
            client.starttls(context=context)
            client.ehlo()
            client.login(username, password)
            client.send_message(message)
    except (OSError, smtplib.SMTPException) as exc:
        raise EmailDeliveryError(f"SMTP delivery failed: {exc}") from exc
