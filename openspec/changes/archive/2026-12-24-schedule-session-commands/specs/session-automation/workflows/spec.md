# Session Automation Workflows Delta

## MODIFIED Requirements

### Requirement: Configure session workflows in settings
Session Automation SHALL let people with Configure create, edit, pause, resume, and remove schedules for an existing session. A schedule SHALL have exactly one trigger and one action: Send prompt or a supported Run command. The plugin SHALL reject invalid definitions and unauthorized changes.

#### Scenario: Configure an idle workflow without prompting the agent
- **WHEN** an authorized person saves After idle for 30 minutes with a Send prompt action
- **THEN** settings show the saved trigger and action without starting a model turn
- **AND** the schedule targets only that existing session.

#### Scenario: Configure an unsupported action
- **WHEN** a caller saves multiple actions, an unregistered command, or invalid command arguments
- **THEN** the plugin rejects the definition without invoking an action.

#### Scenario: Edit another session without access
- **WHEN** a caller without Configure for the target session tries to change its schedule
- **THEN** the plugin refuses the change and leaves the saved schedule unchanged.

### Requirement: Repeat after a fresh idle interval
An After idle schedule SHALL dispatch at most once per idle period. It SHALL wait a full quiet interval before dispatch. After dispatch, only an observed new main-conversation input or Continue SHALL re-arm it. Work caused by After idle actions SHALL NOT re-arm it. Tracked work SHALL still interrupt idle across the session.
#### Scenario: The session stays idle through settlement
- **WHEN** a scheduled reset is admitted and the session stays idle
- **THEN** the schedule waits for new activity even if multiple idle intervals elapse.

#### Scenario: Workflow work settles
- **WHEN** an After idle prompt starts a turn or an After idle compaction starts a task
- **THEN** tracked work blocks the idle countdown but does not re-arm a schedule that already dispatched.

#### Scenario: New activity re-arms a schedule
- **WHEN** the worker observes a new main-conversation input or Continue that did not come from an After idle action
- **THEN** the schedule waits until all tracked work is quiet and a full idle interval has elapsed before dispatching again.

#### Scenario: Restart with uncertain idle time
- **WHEN** a restart interrupts idle observation or dispatch
- **THEN** the plugin reports an interrupted dispatch as Unknown without retrying its occurrence
- **AND** the restart does not re-arm a schedule or count toward a continuous idle interval.

### Requirement: Send a plugin-attributed prompt
Send prompt SHALL submit the configured prompt as the plugin to the occurrence's conversation using follow-up delivery when busy. It SHALL NOT impersonate a person or wait for the model turn to finish.

#### Scenario: Recover after dispatch but before recording completion
- **WHEN** a restart interrupts a prompt dispatch before the scheduler records its admission outcome
- **THEN** the scheduler reports Unknown without sending a second prompt.

#### Scenario: Send a prompt while busy
- **WHEN** Durable accepts a prompt as a follow-up
- **THEN** the occurrence reports Accepted even if the prompt is still queued.

### Requirement: Report occurrence outcomes
Authorized people SHALL see schedule state and the latest dispatch outcome: Accepted, Skipped, Failed, or Unknown. Accepted SHALL mean admission only, not a finished turn or a context change. Recording an outcome SHALL NOT send another model input.

#### Scenario: Inspect an unknown result
- **WHEN** dispatch was interrupted and admission could not be confirmed
- **THEN** the schedule shows Unknown and the plugin does not retry the occurrence.

#### Scenario: Inspect an accepted command
- **WHEN** the worker accepts a reset write or compaction task
- **THEN** the schedule shows Accepted without waiting for placement or a summary
- **AND** a one-shot schedule is done even if the underlying work is pending.

## ADDED Requirements

### Requirement: Discover commands available for scheduling
The command picker SHALL list available server-side adapters, using stable command IDs and the arguments each adapter supports. It SHALL offer Compact context without relying on Context Reset. The scheduler SHALL run commands without an open browser and SHALL NOT run raw command palette callbacks.

#### Scenario: Configure compaction
- **WHEN** an authorized person selects Compact context and enters optional instructions
- **THEN** settings save compaction as the schedule's only action with those instructions.

#### Scenario: A command provider is disabled
- **WHEN** a saved schedule is due and its adapter is no longer available
- **THEN** the plugin reports the command as unavailable without dispatching it or removing the saved action.

### Requirement: Dispatch one action against the pinned target
Each occurrence SHALL pin its action and the target session's main conversation. The scheduler SHALL refuse to dispatch to a stale target and SHALL NOT dispatch the same occurrence twice. It SHALL report Unknown if interrupted before it can record whether dispatch was accepted.

#### Scenario: Main conversation changes before dispatch
- **WHEN** the pinned conversation is no longer the session's main conversation at dispatch
- **THEN** the scheduler skips the occurrence without redirecting it.

#### Scenario: Restart during dispatch
- **WHEN** a restart interrupts an occurrence after it has claimed dispatch and before it records an outcome
- **THEN** the scheduler records Unknown and does not issue the action again for that occurrence.

#### Scenario: Timed schedule becomes due while earlier work is pending
- **WHEN** a new timed slot is due and an earlier dispatch has settled as Accepted but its underlying work is still pending
- **THEN** the scheduler can dispatch for the new slot without waiting for the earlier effect.

## REMOVED Requirements

### Requirement: Finish actions in configured order
**Reason**: Each schedule now dispatches only one action and reports admission. It does not sequence actions or track their completion.

**Migration**: None. There are no deployed multi-action schedules to preserve. Independent schedules do not guarantee effect order.
