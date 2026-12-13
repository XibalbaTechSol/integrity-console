-- Migration 0006: Auth0 Universal Login identity link.
-- auth0_sub is the Auth0 `sub` claim (e.g. google-oauth2|..., github|...),
-- the stable per-connection identity key -- email alone is never the link
-- key for repeat logins, and first-login email linking requires a verified
-- email claim (see app/main.py _login_from_auth0_claims).
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth0_sub TEXT UNIQUE;
CREATE INDEX IF NOT EXISTS idx_users_auth0_sub ON users (auth0_sub);
