from __future__ import annotations

import pytest

from app.auth0_auth import Auth0Error, Auth0Verifier


def test_auth0_verifier_builds_authorize_urls() -> None:
    verifier = Auth0Verifier("dev-xibalba-solutions.us.auth0.com", client_id="PK3wrtR5kJT9sAXfcQRYaJvsH0KfQw9r")
    assert verifier.configured is True
    assert verifier.issuer == "https://dev-xibalba-solutions.us.auth0.com/"

    google_url = verifier.get_authorization_url(
        "google",
        "https://integrity-console-test.onrender.com/auth",
        nonce="n1",
    )
    assert "https://dev-xibalba-solutions.us.auth0.com/authorize?" in google_url
    assert "connection=google-oauth2" in google_url
    assert "response_type=token+id_token" in google_url
    assert "client_id=PK3wrtR5kJT9sAXfcQRYaJvsH0KfQw9r" in google_url

    github_url = verifier.get_authorization_url(
        "github",
        "https://integrity-console-test.onrender.com/auth",
        nonce="n2",
    )
    assert "connection=github" in github_url


def test_auth0_verifier_rejects_empty_token() -> None:
    verifier = Auth0Verifier("dev-xibalba-solutions.us.auth0.com", client_id="PK3wrtR5kJT9sAXfcQRYaJvsH0KfQw9r")
    with pytest.raises(Auth0Error):
        verifier.verify("")
