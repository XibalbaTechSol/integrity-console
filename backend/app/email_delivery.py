"""Email delivery via the one shared Gmail SMTP credential.

Same mailbox and env contract (``GMAIL_SMTP_*``) as every other Xibalba
Render service: the credential lives in each service's Render env vars and
was verified live (SMTP login + delivery) before being copied here.
"""
from __future__ import annotations

import os
import smtplib
import ssl
from email.message import EmailMessage


class EmailDeliveryError(RuntimeError):
    pass


def send_email(to_email: str, subject: str, body: str, *, reply_to: str = "") -> None:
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
        raise EmailDeliveryError("SMTP delivery failed") from exc
