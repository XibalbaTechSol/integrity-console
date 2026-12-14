"""Landing contact form relays via the shared Gmail SMTP credential."""
from __future__ import annotations

import httpx


class _FakeSMTP:
    sent = []
    logged_in = None

    def __init__(self, host, port, timeout=None):
        self.host, self.port = host, port

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return None

    def ehlo(self):
        return self

    def starttls(self, context=None):
        return self

    def login(self, username, password):
        type(self).logged_in = (username, password)

    def send_message(self, message):
        type(self).sent.append(message)


async def test_contact_sends_via_resend_when_key_present(client: httpx.AsyncClient, monkeypatch) -> None:
    """Free-plan Render has no SMTP egress; Resend HTTPS is the primary path."""
    import io
    import json as _json
    import urllib.request as _urlreq

    monkeypatch.setenv("RESEND_API_KEY", "re_test_key")
    monkeypatch.setenv("CONTACT_INBOX", "inbox@example.com")
    captured = {}

    class _Resp(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return None

    _real_urlopen = _urlreq.urlopen

    def fake_urlopen(req, timeout=None):
        if not str(getattr(req, "full_url", "")).startswith("https://api.resend.com"):
            return _real_urlopen(req, timeout=timeout)
        captured["url"] = req.full_url
        captured["auth"] = req.headers.get("Authorization")
        captured["body"] = _json.loads(req.data.decode())
        return _Resp(b'{"id":"test-id"}')

    monkeypatch.setattr("app.email_delivery.urllib.request.urlopen", fake_urlopen)
    resp = await client.post("/contact", json={
        "name": "Jane Visitor", "email": "jane@example.com",
        "organization": "Acme", "message": "Interested in the Integrity Protocol.",
    })
    assert resp.status_code == 200
    assert captured["url"] == "https://api.resend.com/emails"
    assert captured["auth"] == "Bearer re_test_key"
    assert captured["body"]["to"] == ["inbox@example.com"]
    assert captured["body"]["reply_to"] == "jane@example.com"


async def test_contact_sends_via_shared_gmail(client: httpx.AsyncClient, monkeypatch) -> None:
    monkeypatch.delenv("RESEND_API_KEY", raising=False)
    monkeypatch.setenv("GMAIL_SMTP_USERNAME", "shared@gmail.example")
    monkeypatch.setenv("GMAIL_SMTP_PASSWORD", "app-password")
    monkeypatch.setenv("GMAIL_SMTP_FROM", "shared@gmail.example")
    monkeypatch.setenv("CONTACT_INBOX", "inbox@example.com")
    _FakeSMTP.sent, _FakeSMTP.logged_in = [], None
    monkeypatch.setattr("app.email_delivery.smtplib.SMTP", _FakeSMTP)

    resp = await client.post("/contact", json={
        "name": "Jane Visitor", "email": "jane@example.com",
        "organization": "Acme", "message": "Interested in the Integrity Protocol.",
    })
    assert resp.status_code == 200
    assert resp.json()["ok"] is True
    assert _FakeSMTP.logged_in == ("shared@gmail.example", "app-password")
    assert len(_FakeSMTP.sent) == 1
    msg = _FakeSMTP.sent[0]
    assert msg["To"] == "inbox@example.com"
    assert msg["Reply-To"] == "jane@example.com"
    assert "Interested in the Integrity Protocol." in msg.get_content()


async def test_contact_honeypot_short_circuits(client: httpx.AsyncClient) -> None:
    resp = await client.post("/contact", json={
        "name": "Bot", "email": "bot@example.com", "message": "spam", "website": "http://x",
    })
    assert resp.status_code == 200
