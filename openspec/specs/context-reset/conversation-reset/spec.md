# conversation-reset Specification

## Purpose

Let a person clear the main conversation’s active model context without leaving the conversation or deleting its transcript.

## Requirements

### Requirement: Reset from the conversation command menu
The enabled plugin SHALL offer a single **Reset context** action for the main conversation in the Ctrl+K command menu. It SHALL NOT offer the action from a subagent or unrelated view, or where the target or command scope is uncertain. The action SHALL ask for confirmation before submitting a reset and SHALL require no text entry. Where conversation activity is available to the menu, the plugin SHALL make the action unavailable while the target is known to be busy.

#### Scenario: Reset an idle conversation
- **WHEN** an authorized person selects **Reset context** for an idle conversation
- **THEN** the plugin asks for confirmation without asking for text
- **AND** after the person confirms and the reset commits, the plugin shows “Context reset. Earlier messages remain available.”

#### Scenario: Cancel the confirmation
- **WHEN** a person cancels the confirmation
- **THEN** the plugin does not submit a reset or change the draft.

#### Scenario: Focus a subagent or unrelated view
- **WHEN** a person opens the command menu from a subagent conversation or an unrelated view
- **THEN** **Reset context** is not offered and cannot reset the main conversation.

#### Scenario: Menu knows the conversation is busy
- **WHEN** conversation activity is available and the menu observes that the target is busy
- **THEN** **Reset context** cannot be invoked from the menu.

### Requirement: Report placement for the current request
A completion notice SHALL refer to the current request’s confirmed placement, including when another device submits the same note. If placement cannot be established, the plugin SHALL report the accepted request as unconfirmed and SHALL NOT retry it automatically.

#### Scenario: Another device submits the same note
- **WHEN** another device submits the same configured note
- **THEN** the plugin reports completion only if the current request’s placement is confirmed.

#### Scenario: Placement is unconfirmed
- **WHEN** a reset is accepted but its placement cannot be established
- **THEN** the plugin reports the request as unconfirmed without retrying it automatically.

### Requirement: Reset only the authorized target
The target SHALL be the pair of session and conversation key. The server SHALL resolve the key only in the specified session and verify the caller’s authority to configure it. It SHALL refuse a reset if the key is missing in that session, is not that session’s main conversation, or the caller is unauthorized. A refused reset SHALL neither change context nor queue a reset. A reset SHALL NOT affect a conversation in another session, even when both sessions use the same key.

#### Scenario: Reject an invalid target
- **WHEN** a request names a conversation key missing in the specified session, a non-main conversation, or a caller cannot configure that session
- **THEN** the server refuses the reset without changing any conversation.

#### Scenario: Keys overlap across sessions
- **WHEN** two sessions have conversations with the same key and an authorized person resets that key in one session
- **THEN** the other session’s conversation is unchanged.

### Requirement: Replace active history with a passive write
When placed, the reset SHALL replace earlier conversation material in the active model context with the effective configured note. The reset SHALL be a passive write and SHALL NOT independently start a model turn, send a chat message on the person’s behalf, or change any other conversation. Earlier messages SHALL remain in the transcript and accessible through existing history tools subject to their normal permissions.

#### Scenario: Send the next message after a reset
- **WHEN** an authorized person resets an idle conversation with no queued inputs and later sends a new message
- **THEN** the reset itself does not call the model
- **AND** the next model turn sees the effective configured note followed by the new message, without the pre-reset conversation material in active context
- **AND** earlier messages remain readable in the transcript and through the existing conversation history tools.

### Requirement: Configure the reset note by place
The plugin SHALL provide an editable global default reset note and allow project and session overrides through Pi Roam's Settings. The nearest applicable setting SHALL supply the note. Removing an override SHALL restore inheritance. The worker SHALL resolve the effective setting rather than accept arbitrary note text in a reset request, and SHALL refuse the reset if the setting cannot be resolved.

#### Scenario: Set a global default
- **WHEN** an authorized person edits the global reset note and a session has no nearer override
- **THEN** that session's next reset uses the edited note.

#### Scenario: Override and restore inheritance
- **WHEN** authorized people set a project override and then a session override
- **THEN** the session uses its own note, other sessions in the project use the project note, and sessions outside the project use the global note
- **AND** removing the session override restores the project note.

#### Scenario: Initial default
- **WHEN** the plugin is first enabled and no setting has been edited
- **THEN** the note is “This conversation’s context was reset. Earlier messages remain available through the conversation history search and read tools. Consult them when needed.”

### Requirement: Process queued inputs at a boundary
The plugin SHALL allow Durable's normal boundary processing: an idle boundary with queued inputs can place them and start their turn. Durable places queued writes before selected user inputs at a boundary, even if an input was queued earlier.

#### Scenario: An idle boundary has queued inputs
- **WHEN** a reset is admitted while the conversation is idle and Durable has queued user inputs to process
- **THEN** Durable can place the reset before those inputs and start a turn for them.

#### Scenario: A reset races with a run
- **WHEN** a reset is admitted but queued because the conversation became busy
- **THEN** the reset can take effect at the next conversation boundary rather than at admission
- **AND** the plugin does not present admission as a completed reset.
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
