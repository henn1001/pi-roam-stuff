# Session Automation Workflows Specification

## Purpose

Let people configure when workflows run in existing sessions and which actions they perform in order, without requiring the composer or an open browser.

## Requirements

### Requirement: Configure session workflows in settings
Session Automation SHALL let an authorized person create, edit, pause, resume, and remove workflows from settings for an existing session. A workflow SHALL have exactly one trigger and a nonempty ordered list of actions. Settings SHALL support adding, removing, configuring, and reordering Send prompt actions. The plugin SHALL reject unsupported action types, invalid definitions, and unauthorized changes.

#### Scenario: Configure an idle workflow without prompting the agent
- **WHEN** an authorized person saves After idle for 30 minutes with two Send prompt actions
- **THEN** settings show the saved trigger and action order without starting a model turn
- **AND** the workflow targets only that existing session.

#### Scenario: Configure an unsupported action
- **WHEN** a caller submits a definition containing a context reset or a Ctrl+K command ID as an action
- **THEN** the plugin rejects the definition without invoking the action.

#### Scenario: Edit another session without access
- **WHEN** a caller without configuration access to the target session tries to change its workflow
- **THEN** the plugin rejects the change and leaves the saved workflow unchanged.

### Requirement: Run time-based triggers
The plugin SHALL support calendar cron with an explicit IANA time zone, a one-shot delay in minutes, and a repeating interval. Schedules SHALL persist across server restarts and run without an open browser. The plugin SHALL NOT run paused workflows or workflows in archived or removed sessions.

#### Scenario: Run once after a delay
- **WHEN** an enabled workflow is due ten minutes after it was scheduled
- **THEN** the plugin runs one occurrence and marks the one-shot done without scheduling another occurrence.

#### Scenario: Recover multiple missed recurring slots
- **WHEN** multiple cron or interval slots pass while the server is down
- **THEN** the plugin runs at most one catch-up occurrence and schedules the next future slot.

#### Scenario: Resolve a daylight-saving transition
- **WHEN** a cron expression matches a local time that does not exist due to a clock change
- **THEN** the plugin does not run that slot
- **AND** if a matching local time occurs twice, it schedules one slot for that local time, at the earlier instant.

### Requirement: Measure idle across the full session
Across all conversations, including subagents, active runs, queued input, and active or ready Durable-managed agent work (including compaction) SHALL block idle regardless of origin. Provider-cache maintenance, sleeping timers, and asynchronous extension hooks outside Durable SHALL NOT count as activity.

#### Scenario: Subagent keeps a session active
- **WHEN** the main conversation is idle but a subagent is still running
- **THEN** the idle countdown does not start until the full session becomes idle.

#### Scenario: Queued input or compaction blocks idle
- **WHEN** a conversation has queued input or agent compaction is active or ready to run
- **THEN** the session is not idle even if no agent turn is running.

#### Scenario: Provider-cache maintenance does not interrupt an idle spell
- **WHEN** an otherwise idle session has a sleeping provider-cache timer or performs an active provider-cache refresh
- **THEN** the idle countdown continues.

#### Scenario: Untracked asynchronous extension work does not interrupt an idle spell
- **WHEN** an asynchronous extension hook is still in flight outside Durable and there is no tracked agent work
- **THEN** the idle countdown continues.

### Requirement: Repeat after a fresh idle interval
An After idle workflow SHALL start an occurrence only after the configured continuous idle interval. After an occurrence settles, the next interval SHALL start no earlier than settlement and only when the session is idle, even if it remained idle throughout. Any tracked activity interrupts the interval. The workflow SHALL NOT overlap occurrences, require independent activity to re-arm, or accumulate missed idle occurrences.

#### Scenario: Workflow work settles
- **WHEN** an idle-triggered workflow and any tracked work it caused settle with no other tracked work left
- **THEN** a fresh idle interval begins without waiting for new input.

#### Scenario: The session stays idle through settlement
- **WHEN** an occurrence settles and the session stayed idle
- **THEN** the workflow waits the full configured interval from settlement before it can run again.

#### Scenario: Restart with uncertain idle time
- **WHEN** a restart makes the start of the idle interval uncertain
- **THEN** the plugin reconciles any outstanding occurrence before starting a new full idle interval
- **AND** it does not replay missed idle occurrences.

### Requirement: Finish actions in configured order
Each occurrence SHALL pin its target conversation and action order. The plugin SHALL run actions sequentially, wait for each action to finish, and stop on a skip, failure, or unknown outcome. Occurrences of the same workflow SHALL NOT overlap. The plugin SHALL NOT redirect the remainder of an occurrence to a new main conversation.

#### Scenario: Prompt before another action
- **WHEN** Send prompt is accepted but its turn is still queued or running
- **THEN** the next action waits for successful completion of that prompt's turn rather than accepting an unrelated final answer.

### Requirement: Send a plugin-attributed prompt
Send prompt SHALL submit the configured prompt as the plugin to the occurrence's conversation using follow-up delivery when busy. It SHALL NOT impersonate a person. Recovery SHALL NOT submit the same action twice or treat admission as completion.

#### Scenario: Recover after dispatch but before recording completion
- **WHEN** a worker or server restarts after accepting a prompt action
- **THEN** the plugin reconciles the original action or records an unknown outcome without sending a second prompt.

### Requirement: Report occurrence outcomes
The plugin SHALL show authorized people whether a workflow is waiting, due, paused, or done and report its latest outcome, distinguishing success, skip, failure, and unknown. Recording an outcome SHALL NOT send another model input.

#### Scenario: Inspect an unknown result
- **WHEN** recovery cannot verify completion of the first prompt
- **THEN** the workflow shows an unknown outcome and does not send the next prompt.
