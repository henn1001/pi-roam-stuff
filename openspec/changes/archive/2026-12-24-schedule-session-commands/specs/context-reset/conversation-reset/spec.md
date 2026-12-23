# Context Reset Delta

## ADDED Requirements

### Requirement: Reset context from an authorized schedule
When Context Reset and Session Automation are enabled, Context Reset SHALL offer Reset context as a scheduled action. Scheduled reset SHALL use the same target, note, and passive-write rules as interactive reset. Configuration SHALL require Configure access to the target session. Dispatch SHALL use the authorized server path without impersonating a person or asking for confirmation at run time.

#### Scenario: Schedule a reset without an open browser
- **WHEN** an authorized reset schedule is due with no browser open
- **THEN** it submits a passive reset write for the pinned main conversation using the effective note
- **AND** it reports Accepted at admission without claiming placement or deleting transcript entries.

#### Scenario: The main conversation changed
- **WHEN** a scheduled reset's pinned conversation is no longer the session's main conversation
- **THEN** Context Reset refuses the action without resetting either conversation.

#### Scenario: Enable a new reset action
- **WHEN** an authorized person configures a schedule to use a new Reset context action
- **THEN** settings require explicit confirmation of unattended reset before it can run.
