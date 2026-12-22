# roam-control/cli Specification

## Purpose

Let the Pi owner authenticate locally and manage sessions from a command line.

## Requirements

### Requirement: Device-link authentication
The CLI SHALL redeem a Pi sign-in-another-device link on its origin and store one origin and token at `$XDG_CONFIG_HOME/pi/pirocli-auth.json`, defaulting to `~/.config/pi/pirocli-auth.json`, with mode 0600. It SHALL refuse a second login until logout.

#### Scenario: Log out
- **WHEN** logout succeeds or the sign-in is already invalid (401)
- **THEN** the CLI removes the local credential.

### Requirement: Protect sign-in transport
The CLI SHALL require HTTPS except for loopback HTTP, reject invalid sign-in links, and refuse HTTP redirects so credentials are not forwarded to another origin.

#### Scenario: Remote HTTP link
- **WHEN** a user supplies a non-loopback HTTP sign-in link
- **THEN** the CLI rejects it without redeeming it.

### Requirement: Session commands and output
The CLI SHALL provide projects, sessions, create, send, answers and stop commands. These session and project commands SHALL print JSON when stdout is piped or `--json` is selected, and formatted output otherwise.

#### Scenario: Piped session list
- **WHEN** the user pipes the sessions command
- **THEN** the CLI prints the API response as JSON.

### Requirement: Retryable send identifier
The CLI SHALL print a generated or user-supplied request ID to stderr before sending and accept `--request-id` for retrying the same input. It SHALL default busy behavior to `followUp` and allow `steer`.

#### Scenario: Timeout on send
- **WHEN** a send times out
- **THEN** the user can reuse the printed ID for the same input, subject to conversation-scoped deduplication.

### Requirement: Working folders in terminal lists
The project and session tables SHALL label the workspace breadcrumb `Workspace` and the working folder `Folder`. The folder display SHALL identify the machine for a remote folder.

#### Scenario: Long folder path
- **WHEN** a folder path does not fit in the terminal column
- **THEN** the CLI shortens it from the left with a leading ellipsis, retaining the path suffix and any remote machine label.

#### Scenario: No working folder
- **WHEN** a project or session has no folder location
- **THEN** the CLI displays `—` in the Folder column.

### Requirement: Show model settings in lists
Project and session lists SHALL show provider, model ID and thinking level in terminal and JSON output. Project values SHALL represent inherited defaults for new sessions; session values SHALL represent the effective main conversation settings. Missing selections SHALL be shown explicitly.

#### Scenario: Inherited project model
- **WHEN** a project inherits its model settings from an ancestor
- **THEN** its list row shows those inherited settings.

#### Scenario: Session override
- **WHEN** a session's main conversation has model settings different from its project defaults
- **THEN** its row shows the conversation's effective settings.

### Requirement: Select model when sending
The CLI SHALL accept `send --model` as an exact model ID, optionally prefixed by the official provider type ID as `provider/` and optionally suffixed by `:thinking`. Provider display names and account UUIDs SHALL NOT be accepted as qualifiers. It SHALL NOT provide a separate `--thinking` option. Unknown or ambiguous choices and unsupported thinking levels SHALL fail without sending.

#### Scenario: Supported forms
- **WHEN** a user supplies `gpt-6-luna`, `github-copilot/gpt-6-luna`, `github-copilot/gpt-6-luna:low`, or `gpt-6-luna:low` and the choice resolves uniquely
- **THEN** the CLI requests that selection before sending.

#### Scenario: No thinking suffix
- **WHEN** the selected model has no thinking suffix
- **THEN** the existing effective thinking level is preserved, and an unsupported level causes an error.

#### Scenario: Ambiguous model
- **WHEN** an unqualified model ID matches more than one available provider
- **THEN** the command fails without changing settings or sending input.
