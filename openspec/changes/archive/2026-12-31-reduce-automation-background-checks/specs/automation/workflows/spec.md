# Automation Workflows Delta

## ADDED Requirements

### Requirement: Limit routine scheduler wakeups
Automation SHALL use one shared automatic scheduler tick at each full wall-clock minute while eligible work exists. It SHALL NOT wake for an individual deadline between ticks or arm the tick when no eligible work exists. Manual runs SHALL NOT wait for the tick.

#### Scenario: A slot becomes due between ticks
- **WHEN** a slot is due at 00:01:05
- **THEN** its first opportunity to run is the 00:02:00 tick, with 00:01:05 retained as the due time.

### Requirement: Limit routine idle eligibility checks
After the initial eligibility check, Automation SHALL wait one minute between routine checks of an After idle schedule. It SHALL preserve continuous session activity observation between routine checks without weakening the existing idle and re-arm rules.

#### Scenario: The session stays busy or is waiting to re-arm
- **WHEN** a routine idle check finds the session busy or the schedule still waiting for new input
- **THEN** the next routine check is scheduled one minute later.

#### Scenario: Activity occurs between checks
- **WHEN** tracked session work starts and ends between two routine checks
- **THEN** the next check uses that activity when determining continuous idle.

### Requirement: Limit run history maintenance frequency
Automation SHALL run the periodic run-history cleanup on startup and hourly thereafter. Diagnostics SHALL NOT be returned after 30 days. Cached summaries past their 30-day limit can remain visible until the next cleanup pass.

#### Scenario: The scheduler remains online after cleanup
- **WHEN** startup cleanup finishes and the scheduler stays online
- **THEN** the next periodic cleanup waits one hour.

## MODIFIED Requirements

### Requirement: Run time-based triggers
The plugin SHALL support calendar cron with an explicit IANA time zone, a one-shot delay in minutes, and a repeating interval. Schedules SHALL persist across server restarts and run without an open browser. The plugin SHALL NOT run paused workflows or workflows in archived or removed sessions.

#### Scenario: Run once after a delay
- **WHEN** an enabled workflow is due ten minutes after it was scheduled
- **THEN** the plugin runs one occurrence and marks the one-shot done without scheduling another occurrence.

#### Scenario: Recover multiple missed recurring slots
- **WHEN** multiple cron or interval slots pass while the server is down
- **THEN** the next tick considers only the newest unhandled due slot, skips it if outside grace, and advances along the original cadence.

#### Scenario: Resolve a daylight-saving transition
- **WHEN** a cron expression matches a local time that does not exist due to a clock change
- **THEN** the plugin does not run that slot
- **AND** if a matching local time occurs twice, it schedules one slot for that local time, at the earlier instant.

#### Scenario: Apply missed-run grace
- **WHEN** a tick considers the newest unhandled due slot, during normal operation or after an interruption
- **THEN** the slot is eligible only if its age at that tick is no greater than the configured grace, measured from the original due time
- **AND** an expired slot settles as Skipped with reason Grace expired.

#### Scenario: Configure grace
- **WHEN** a time-based workflow is configured
- **THEN** the grace defaults to 12 hours, the minimum is one minute, and Off is not available.

#### Scenario: Apply one-minute grace across consecutive ticks
- **WHEN** a slot due at 00:01:05 has one minute of grace
- **THEN** it is within grace at 00:02:00 and expired at 00:03:00
- **AND** picking it up at its first eligible tick counts as Scheduled, not Catch-up.
