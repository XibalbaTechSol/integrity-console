# Security Policy

## Supported versions

Security fixes land on `main` and ship in the next release. Please reproduce
issues against `main` (or the latest release tag) before reporting.

## Reporting a vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities,
especially anything involving authentication (Auth0/session handling), API
keys, custody-wallet display/actions, or tenant isolation.

Email **jacob@xibalbasolutions.com** with:

- a description of the issue and its impact,
- reproduction steps or a proof of concept,
- affected versions/commits, if known.

We aim to acknowledge reports within a few business days and to coordinate a
fix and disclosure timeline with you. Please do not test against deployments
you do not own, and do not access or modify other people's data.

## Scope notes

- Never commit credentials, API keys, private keys/seed material, real
  connection strings, or customer data. The console renders explicit
  unavailable states when backends are stopped — it never fabricates data.
- Authentication, session, custody, and proxy-to-Oracle/BCC changes are
  security-sensitive: expect maintainer review before implementation.
