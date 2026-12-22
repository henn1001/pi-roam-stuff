# Spec Delta

## ADDED Requirements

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
