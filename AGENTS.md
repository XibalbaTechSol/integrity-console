# Integrity Console agent instructions

Follow the binding feature-development standard in `/home/xibalba/.hermes/WORKFLOW.md`.
Do feature work in an `xb-wt` worktree; never develop in the read-only base
checkout under `~/Projects/integrity-console`.

## Validation target: deployed first

When validating anything associated with the Integrity Protocol, validate the
deployed/cloud version first. A localhost result does not prove deployed
behavior. For the console, the current deployed targets are the hosted console
at <https://integrity-console-test-d8q0.onrender.com> and User API at
<https://integrity-userapi-test-qdaz.onrender.com>; discover current
URLs from service/deployment configuration rather than assuming a host.

Builds, lint, and package tests may run locally. Use localhost for live UI or
API validation only when the console surface or component under test has no
deployed/cloud version, the deployed host is unavailable, or the work is
explicitly validating an undeployed local UI/API change. State which target
was used and why any localhost fallback was necessary. Verify hostname and
service identity, not merely a port or process name.
