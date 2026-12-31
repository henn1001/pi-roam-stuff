# Proposal

## Why

Scheduled work needs a way to check whether a prompt is needed and to show what happened without adding noise to the session transcript. Narrow scheduled actions to prompts; keep Compact and Reset as interactive operations.

## What Changes

- Make schedules prompt-only. **BREAKING:** Delete scheduled Compact and Reset jobs before upgrading. Leftover command jobs are refused, not converted or dispatched.
- Add an optional owner-approved Bash precheck on the session's supported Linux host and working folder. Test the draft only after confirmation and never send a prompt from a test.
- Record scheduled, catch-up, and manual runs separately from the transcript. Limit catch-up by missed-run grace and do not replay ambiguous work. **Run now** bypasses the precheck and preserves the scheduled slot.
- Provide separate Automations and Runs views, with search, filters, details, and a protected editor draft.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `automation/workflows`: Prompt-only scheduling, precheck authorization, bounded run history, catch-up policy, and owner UI.
- `context-reset/conversation-reset`: Remove the scheduled reset contract; retain interactive reset.

## Impact

Automation's scheduler, Configure API, worker boundary, durable store, and Coding and session Settings UI change. Context Reset drops its schedule adapter. Prompt schedules are retained; recorded occurrence data upgrades in place. Prechecks depend on Pi Roam's Linux local or SSH execution path.
