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
