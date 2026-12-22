# Proposal

## Why

Roam Control has implemented behavior but no OpenSpec baseline. A reviewed contract supports future changes without promoting historical proposals to requirements.

## What Changes

- Record implemented HTTP and CLI behavior against the code, tests and current README; preserve behavior rather than adding features.
- Record verification gaps during apply and assess historical documentation only after review and approval.

## Capabilities

### New Capabilities
- `roam-control/session-api`: Owner-only session and project HTTP operations.
- `roam-control/cli`: Local authentication, transport and command-line behavior.

### Modified Capabilities

None.

## Impact

Adds specifications for `packages/roam-control/`; no runtime or dependency changes intended. `docs/session-cli.md` is an implemented-status summary, not an authority for unimplemented proposals.
