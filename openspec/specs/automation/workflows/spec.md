# Automation Workflows Specification

## Purpose

Let people schedule one prompt per trigger in an existing session, without requiring the composer or an open browser.

## Requirements

### Requirement: Configure session workflows in settings
Automation SHALL let people with Configure create, edit, pause, resume, and remove schedules for an existing session. A schedule SHALL have exactly one trigger and one prompt. The plugin SHALL reject invalid definitions and unauthorized changes.

#### Scenario: Manage workflows independently of agent tool permissions
- **WHEN** a person with Configure opens **Automations** in an existing session’s Settings
- **THEN** the session workflow controls are available even if the Automations entry is inherited or **Automation tools** are disabled
- **AND** disabling **Automation tools** does not stop existing schedules.

#### Scenario: Configure an idle workflow without prompting the agent
- **WHEN** an authorized person saves After idle for 30 minutes with a Send prompt action
- **THEN** settings show the saved trigger and action without starting a model turn
- **AND** the schedule targets only that existing session.

#### Scenario: Configure an unsupported action
- **WHEN** a caller saves multiple actions or a command action
- **THEN** the plugin rejects the definition without invoking an action.

#### Scenario: Edit another session without access
- **WHEN** a caller without Configure for the target session tries to change its schedule
- **THEN** the plugin refuses the change and leaves the saved schedule unchanged.

### Requirement: Run time-based triggers
The plugin SHALL support calendar cron with an explicit IANA time zone, a one-shot delay in minutes, and a repeating interval. Schedules SHALL persist across server restarts and run without an open browser. The plugin SHALL NOT run paused workflows or workflows in archived or removed sessions.

#### Scenario: Run once after a delay
- **WHEN** an enabled workflow is due ten minutes after it was scheduled
- **THEN** the plugin runs one occurrence and marks the one-shot done without scheduling another occurrence.

#### Scenario: Recover multiple missed recurring slots
- **WHEN** multiple cron or interval slots pass while the server is down
- **THEN** the plugin considers only the newest missed occurrence within the configured grace and schedules the next future slot.

#### Scenario: Resolve a daylight-saving transition
- **WHEN** a cron expression matches a local time that does not exist due to a clock change
- **THEN** the plugin does not run that slot
- **AND** if a matching local time occurs twice, it schedules one slot for that local time, at the earlier instant.

#### Scenario: Apply missed-run grace
- **WHEN** the newest eligible time-based slot is recovered after downtime
- **THEN** it is skipped if catch-up is Off or the slot is outside grace
- **AND** new configured time-based schedules default to 12 hours of grace while existing schedules without grace retain their prior catch-up behavior.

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
An After idle schedule SHALL dispatch at most once per idle period. It SHALL wait a full quiet interval before dispatch. After dispatch, only an observed new main-conversation input or Continue SHALL re-arm it. Work caused by After idle actions SHALL NOT re-arm it. Tracked work SHALL still interrupt idle across the session.
#### Scenario: The session stays idle through settlement
- **WHEN** an automatic attempt settles and the session stays idle
- **THEN** the schedule waits for new activity even if multiple idle intervals elapse.

#### Scenario: Workflow work settles
- **WHEN** an After idle prompt starts a turn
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
Authorized people SHALL see schedule state and the latest dispatch outcome: Accepted, Skipped, Failed, or Unknown. Accepted SHALL mean admission only, not a finished turn. Recording an outcome SHALL NOT send another model input.

#### Scenario: Inspect an unknown result
- **WHEN** dispatch was interrupted and admission could not be confirmed
- **THEN** the schedule shows Unknown and the plugin does not retry the occurrence.

#### Scenario: Keep manual and automatic attempts separate
- **WHEN** a person selects Run now on a paused or enabled schedule
- **THEN** the plugin records a manual run without invoking the precheck, consuming a one-shot, or moving the next slot.

### Requirement: Gate automatic prompts on an owner-approved precheck
The plugin SHALL run an optional approved Bash precheck noninteractively on the session's exact supported Linux machine and working folder. It SHALL NOT fall back to another machine. It SHALL recheck approval and target identity before shell launch and prompt dispatch. Session Configure alone SHALL NOT grant shell authorization. The timeout SHALL stop the command's process group, not processes that detach from it.

#### Scenario: Reject a check that does not pass
- **WHEN** a precheck exits nonzero, times out, or fails to launch
- **THEN** the scheduler does not send the prompt and shows a skipped run with a reason.

#### Scenario: Lose contact after submission
- **WHEN** the plugin cannot determine whether a submitted command ran
- **THEN** the run is Unknown and the plugin neither sends the prompt nor replays the command.

#### Scenario: Test a precheck
- **WHEN** an authorized owner confirms Test precheck
- **THEN** the plugin executes the draft command without sending a prompt or changing the schedule.

#### Scenario: Invalidate approval when the target changes
- **WHEN** the session moves to another host or folder, or the configured SSH destination changes
- **THEN** the precheck requires new approval; the scheduler does not run it against the new target under the old approval.

### Requirement: Keep run history separate from the transcript
Automation SHALL show a separate bounded history of scheduled, catch-up and manual runs. It SHALL record the target, timing, result and reason. Bounded precheck output SHALL be available only to authorized owners in run details or the private precheck test result. Precheck output SHALL NOT appear in a prompt, transcript or overview payload.

#### Scenario: Inspect a skipped precheck
- **WHEN** an authorized owner opens a run skipped by a precheck
- **THEN** the run details can show bounded diagnostics without exposing them in the list or transcript.

### Requirement: Refuse legacy command schedules
Automation SHALL NOT arm, dispatch, or convert a legacy Compact or Reset job. This SHALL NOT change the interactive commands.

#### Scenario: Upgrade with a leftover command job
- **WHEN** the plugin loads a stored Compact or Reset job from the previous version
- **THEN** it refuses both timed and manual dispatch without interpreting the job as a prompt.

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

### Requirement: Manage automations and runs from Coding
The Coding rail SHALL retain New and Search and provide an owner-only Automations overview. The overview SHALL offer separate Automations and Runs views with search, filters, and in-pane details. New automation SHALL be available in both views.

#### Scenario: Dismiss either filter panel
- **WHEN** the owner clicks outside the open Filters panel or presses Escape
- **THEN** the panel closes without clearing the filters.

#### Scenario: Close an edited draft
- **WHEN** the owner attempts to close the editor with unsaved edits
- **THEN** an in-app confirmation offers to discard the edits or return to the unchanged draft.

#### Scenario: Confirm a shell operation from the editor
- **WHEN** an authorized owner selects Test precheck or saves a definition with a precheck
- **THEN** the editor asks for explicit confirmation in the app before running the test or authorizing the save.

#### Scenario: Inspect an accepted run
- **WHEN** an owner opens an accepted run's details
- **THEN** the details show the pinned conversation reference and offer Open session without embedding the transcript or claiming that the turn completed.
