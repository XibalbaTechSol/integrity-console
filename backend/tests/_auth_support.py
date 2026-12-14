"""Shared test helper: provision a user + session token directly.

Human identity is Auth0-only now, so tests no longer register users over
HTTP; they provision the row the Auth0 callback would create and mint the
same local session JWT (app.security.create_access_token).
"""
from __future__ import annotations

import asyncpg

from app.config import settings
from app.security import create_access_token


async def issue_test_token(email: str) -> str:
    conn = await asyncpg.connect(settings.database_url)
    try:
        row = await conn.fetchrow(
            "INSERT INTO users (email, auth0_sub) VALUES ($1, $2) "
            "ON CONFLICT (email) DO NOTHING RETURNING id",
            email, f"auth0|test-{email}",
        )
        if row is None:
            row = await conn.fetchrow("SELECT id FROM users WHERE email = $1", email)
    finally:
        await conn.close()
    return create_access_token(user_id=str(row["id"]), settings=settings)
