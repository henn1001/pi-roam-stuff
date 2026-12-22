# Proposal

## Why

App Launcher has implemented behavior but no OpenSpec baseline. A reviewed spec will give future changes a durable contract without treating historical proposals as requirements.

## What Changes

- Record the existing launcher behavior as an initial spec, checked against code and tests.
- Preserve current behavior; do not introduce new launcher features.

## Capabilities

### New Capabilities
- `app-launcher/launching`: Owner-invoked launching of configured applications in a local session folder.

### Modified Capabilities

None.

## Impact

Adds OpenSpec artifacts for `packages/app-launcher/`. No runtime, API, or dependency changes are intended.
