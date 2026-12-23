# Context Reset Delta

## ADDED Requirements

### Requirement: Reset context from an authorized workflow
When Context Reset and Session Automation are enabled, Context Reset SHALL offer Reset context as a workflow action. A scheduled reset SHALL use the same target, note, and passive-write rules as an interactive reset. Configuration SHALL require Configure access to the target session. Unattended execution SHALL use the scheduler's authorized server path, with no person impersonation or confirmation dialog at run time.

#### Scenario: Schedule a reset without an open browser
- **WHEN** an authorized person enables a workflow containing Reset context and the workflow later runs with no browser open
- **THEN** the action resets only the pinned main conversation using its effective note and preserves the transcript.

#### Scenario: The main conversation changed
- **WHEN** a scheduled reset's pinned conversation is no longer the session's main conversation
- **THEN** Context Reset refuses the action without resetting either conversation.

#### Scenario: Reset appears in a workflow being enabled
- **WHEN** an authorized person enables a workflow with a new Reset context action in settings
- **THEN** settings require explicit confirmation of unattended context reset before enabling it.
