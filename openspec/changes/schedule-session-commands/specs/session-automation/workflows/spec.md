# Session Automation Workflows Delta

## MODIFIED Requirements

### Requirement: Configure session workflows in settings
Session Automation SHALL let an authorized person create, edit, pause, resume, and remove workflows from settings for an existing session. A workflow SHALL have exactly one trigger and a nonempty ordered list of actions. Settings SHALL support adding, removing, configuring, and reordering Send prompt and Run command actions. The plugin SHALL reject unsupported action types, invalid definitions, and unauthorized changes.

#### Scenario: Configure an idle workflow without prompting the agent
- **WHEN** an authorized person saves After idle for 30 minutes with two Send prompt actions
- **THEN** settings show the saved trigger and action order without starting a model turn
- **AND** the workflow targets only that existing session.

#### Scenario: Configure an unsupported action
- **WHEN** a caller submits a definition containing an unregistered command ID or invalid command arguments
- **THEN** the plugin rejects the definition without invoking the action.

#### Scenario: Edit another session without access
- **WHEN** a caller without configuration access to the target session tries to change its workflow
- **THEN** the plugin rejects the change and leaves the saved workflow unchanged.

## ADDED Requirements

### Requirement: Discover commands available for scheduling
The command picker SHALL list commands with available server-side adapters, using stable command IDs and the arguments each adapter supports. It SHALL offer Compact context without relying on Context Reset. The scheduler SHALL run commands without an open browser and SHALL NOT run raw command palette callbacks.

#### Scenario: Configure a compaction before a prompt
- **WHEN** an authorized person adds Compact context with optional instructions followed by Send prompt
- **THEN** settings save and show both actions in that order.

#### Scenario: A command provider is disabled
- **WHEN** a saved workflow reaches a command whose adapter is no longer available
- **THEN** the plugin reports the command as unavailable and stops the occurrence without running later actions or removing the saved command.

### Requirement: Apply command effects before advancing
The scheduler SHALL dispatch a command only against the pinned target and advance only when that command's effect is confirmed or the adapter confirms a successful no-op. Acceptance, unrelated activity, and session idle SHALL NOT establish completion.

#### Scenario: Compaction has a queued summary
- **WHEN** Compact context finishes generating its summary but the summary write is still queued
- **THEN** the next action waits until that summary is placed.

#### Scenario: Nothing to compact
- **WHEN** Compact context completes without a summary because there is nothing to compact
- **THEN** the workflow advances without reporting a context change.

#### Scenario: A reset precedes a prompt
- **WHEN** Reset context is accepted but not yet placed
- **THEN** the scheduler does not submit the following Send prompt until that reset is confirmed placed.

### Requirement: Reconcile command dispatch after interruption
After interruption, the scheduler SHALL reconcile the original command if it can identify it. If the result cannot be established, the scheduler SHALL report an unknown outcome and stop without redispatching the command or running later actions.

#### Scenario: Restart with a recorded command receipt
- **WHEN** a restart interrupts a command with a saved receipt
- **THEN** the scheduler checks that receipt and advances only on confirmed completion or a confirmed no-op.

#### Scenario: Restart during dispatch
- **WHEN** a restart interrupts dispatch and the scheduler cannot identify the original operation
- **THEN** it stops the occurrence as unknown without issuing another reset or compaction.
