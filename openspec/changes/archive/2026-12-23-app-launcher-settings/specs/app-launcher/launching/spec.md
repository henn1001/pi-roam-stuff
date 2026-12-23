# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
