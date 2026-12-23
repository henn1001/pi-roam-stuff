# app-launcher/launching Specification

## Purpose

Let the Pi owner open a session's local working folder in a configured application on the Pi host.

## Requirements

### Requirement: Application picker
The session command menu SHALL offer an Open in… picker listing the configured application labels and allow selection by label.

#### Scenario: Configured application selected
- **WHEN** the owner selects an application in the picker
- **THEN** the launcher attempts to open the current session folder with that application.

#### Scenario: No applications configured
- **WHEN** the configuration contains an empty list
- **THEN** the picker indicates that no applications are available.

### Requirement: Host-owned configuration
The launcher SHALL select the entire application list from the first available source: session setting, nearest project setting, enabled Pi host configuration file, global setting, then default. The file is `$XDG_CONFIG_HOME/pi/app-launcher.json`, or `~/.config/pi/app-launcher.json` when XDG_CONFIG_HOME is unset. It SHALL resolve configuration again for listing and launching. Only the Pi owner SHALL be able to change settings.

#### Scenario: Configuration absent
- **WHEN** no launcher list is configured in any applicable source
- **THEN** the launcher offers VS Code with executable `code` and the session folder argument.

#### Scenario: Scoped setting overrides file
- **WHEN** a session or nearest project has a saved list and the file is enabled and exists
- **THEN** the launcher uses the scoped list instead of the file.

#### Scenario: File overrides global setting
- **WHEN** no scoped list exists and the enabled configuration file exists
- **THEN** the launcher uses the file's entire list instead of the global setting.

#### Scenario: Empty list overrides lower priority sources
- **WHEN** the highest-priority available source contains an empty list
- **THEN** the launcher offers no applications.

#### Scenario: Invalid or unreadable file
- **WHEN** the enabled file is the highest-priority available source but is invalid or cannot be read
- **THEN** listing or launching reports an error instead of falling back to the global setting or default.

#### Scenario: Configuration changes before selection
- **WHEN** a listed application's ID is no longer configured at launch time
- **THEN** the launcher rejects the selection rather than running a stale command.

### Requirement: Validate configuration
Each entry SHALL have a unique ID containing only letters, digits, underscores or hyphens, a nonblank label, a nonempty executable without NUL, and an array of string arguments without NUL. Invalid configuration SHALL be rejected.

#### Scenario: Duplicate IDs
- **WHEN** the configuration contains two entries with the same ID
- **THEN** listing or launching reports an error.

### Requirement: Owner and session access
The launcher SHALL admit only the Pi owner and SHALL verify session access before launching. The client SHALL select a host-configured entry by ID, not supply an executable or arguments.

#### Scenario: Unauthorized caller
- **WHEN** a non-owner requests launcher access or the owner lacks access to the session
- **THEN** no application is launched.

### Requirement: Local desktop prerequisites
The launcher SHALL launch only on Linux, for a session on This device with an existing absolute working directory and a Pi server display environment: DISPLAY, or both WAYLAND_DISPLAY and XDG_RUNTIME_DIR, must be set and nonempty. It SHALL report errors rather than substitute another folder.

#### Scenario: Remote session
- **WHEN** the session's machine is not This device
- **THEN** launch fails without starting the application.

#### Scenario: Missing desktop or folder
- **WHEN** the server has no supported desktop display or the session folder is absent or invalid
- **THEN** launch fails without starting the application.

### Requirement: Literal process execution
The launcher SHALL execute the configured application on the Pi host without a shell, with the session folder as working directory. Each argument exactly equal to `{folder}` SHALL be replaced by the folder as one argument; other arguments SHALL remain literal. The process SHALL inherit only the launcher's restricted desktop and locale environment.

#### Scenario: Folder contains shell metacharacters
- **WHEN** the folder contains spaces or shell metacharacters and `{folder}` is an argument
- **THEN** the application receives the exact folder as one argument and no shell interprets it.

### Requirement: Spawn result
The launcher SHALL report a spawn error as a failure. A successful launch SHALL mean the process spawned, not that a window appeared.

#### Scenario: Executable missing
- **WHEN** the configured executable cannot be spawned
- **THEN** the launcher reports an error.

### Requirement: Launcher setting management
The Pi owner SHALL be able to view and edit launcher lists in global, project and session settings. Settings SHALL use the same entry fields and validation as the file, persist across restarts, and allow an empty list. The interface SHALL show the source priority and active source.

#### Scenario: Save launcher list
- **WHEN** the owner saves a valid launcher list in a session
- **THEN** subsequent listings and launches for that session use the saved list.

#### Scenario: Invalid setting
- **WHEN** an invalid launcher list is submitted
- **THEN** it is rejected and no invalid configuration is saved.

#### Scenario: Remove scoped list
- **WHEN** the owner removes a scoped launcher list
- **THEN** the next available source supplies the list.

### Requirement: Host file inclusion
The owner SHALL be able to enable or disable use of the host file at global, project and session scope. The choice SHALL inherit from the nearest scope with a saved choice and default to enabled. Removing a local choice SHALL restore inheritance.

#### Scenario: File disabled
- **WHEN** file use is disabled for a session
- **THEN** the launcher skips the host file when selecting the session's list.

#### Scenario: Inherited file choice
- **WHEN** a session has no local file choice
- **THEN** it inherits the nearest project choice, or the global choice if none exists.
