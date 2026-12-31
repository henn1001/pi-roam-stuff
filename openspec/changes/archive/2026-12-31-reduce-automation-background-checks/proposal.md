# Proposal

## Why

Automation does not need sub-minute background polling. Idle checks can read conversation state, and the run-history cleanup scans the ledger every minute even though retention is measured in days.

## What Changes

- Use one shared scheduler tick at each wall-clock minute boundary. Do not wake the scheduler for individual deadlines.
- Replace **Off** with a minimum grace of one minute. Use the same window from the original due time for normal ticks and recovery.
- Check idle eligibility at one-minute intervals after the initial check. Extend the observation lease so routine checks do not lose activity continuity.
- Keep startup cleanup and run subsequent ledger cleanup hourly.
- Leave trigger intervals, the default 12-hour grace, and manual dispatch unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `automation/workflows`: Define minute-boundary dispatch and grace, and reduce idle and run-history checks.

## Impact

Automation scheduler, idle worker, editor, workflow validation, focused timing tests, and the plugin README. No storage migration.
