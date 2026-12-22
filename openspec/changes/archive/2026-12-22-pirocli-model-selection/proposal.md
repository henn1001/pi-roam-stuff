# Proposal

## Why

Pirocli does not show the model or thinking level used by projects and sessions, and cannot select them when sending input.

## What Changes

- Show inherited project defaults and effective session provider, model and thinking in terminal and JSON lists.
- Accept `send --model` with an exact model ID, optional provider prefix and optional `:thinking` suffix. Reject unknown or ambiguous choices.
- Configure the session before sending, preserving its current thinking level when the suffix is omitted. Do not add a separate `--thinking` flag.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `roam-control/cli`: List model settings and select a model on send.
- `roam-control/session-api`: Return model settings and configure them before sending.

## Impact

Changes the Roam Control HTTP API, plugin and Python CLI, along with their tests and README. Model selection persists and can affect a running session.
