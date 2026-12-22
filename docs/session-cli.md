# Session CLI

**Status:** Implemented

[`packages/roam-control/`](../packages/roam-control/) provides the owner-authenticated HTTP routes and Python `pirocli.py` CLI. Its [README](../packages/roam-control/README.md) documents installation, commands, authentication and the API.

## Shipped scope

- List projects and sessions, optionally filtering sessions by project; create sessions at the Pi root or under a project, with inherited defaults or an explicit folder on This device.
- Send to the current main conversation, read recent final answers and stop an active run. CLI output is formatted in a terminal and JSON when piped or requested.
- Redeem a Pi device sign-in link and keep the owner credential locally. Every route verifies the caller is the Pi owner. Creation uses the owner's Make permission; send, answers and stop use server-level `SessionControl`, without per-session ACLs. This intentionally differs from the original proposal for person-scoped Send admission.

Create and send are separate effects; create is not idempotent. Send request IDs deduplicate only within a conversation, and this API does not pin the main conversation. Answers are bounded recent transcript results, not a request-correlated wait. The device-link exchange uses Pi's browser flow rather than a documented CLI token API. See the plugin README for operational details and security boundaries.

## Validation and remaining limits

On Pi Roam 1.10.0, isolated-Pi tests exercised owner and non-owner access, device-link login, global and project creation, inherited and explicit paths, project filtering, send, answers, stop and logout. CLI tests covered JSON and terminal output, credential permissions and HTTPS policy. An actual model-generated answer was not verified in those tests.

There is no prompt-specific wait or streaming API. Implementing one requires a supported correlation from accepted input to a terminal run result; session idle or the latest answer is insufficient evidence. No general multi-user authorization or per-session ACL is promised by this owner-only interface.
