# Proposal

## Why

Session Automation needs to run standalone context maintenance without an open browser. Standalone schedules only need to show whether the worker accepted the action. Waiting for the effect adds recovery and bookkeeping without helping this use case.

## What Changes

- **BREAKING:** Replace the ordered action list with one action per schedule: **Send prompt**, **Compact context**, or **Reset context** when its provider is enabled. Keep the timed triggers. After idle dispatches once per idle period and waits for new main-conversation input or Continue before it can dispatch again.
- **BREAKING:** Show **Accepted** at admission. Do not monitor model turns, compaction summaries, or reset placement. If a dispatch was interrupted and admission is uncertain, report **Unknown** without retrying that occurrence.
- Keep Configure checks, confirmation before enabling an unattended reset, and independent plugin enablement. Interactive Ctrl+K commands are unchanged.
- Remove compatibility with the development-only multi-action definitions and journals. No workflow data needs migration.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `session-automation/workflows`: Schedule one action and report its admission outcome.
- `context-reset/conversation-reset`: Offer an optional scheduled reset that uses the same passive write as interactive reset.

## Impact

Simplifies the settings editor, runner, worker contracts, and schedule storage. Removes action ordering, completion observers, and receipt reconciliation from Session Automation. Neither Pi Roam nor Durable changes.
