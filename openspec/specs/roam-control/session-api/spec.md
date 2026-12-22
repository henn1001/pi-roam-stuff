# roam-control/session-api Specification

## Purpose

Expose owner-controlled project and session operations through a Pi HTTP API.

## Requirements

### Requirement: Owner-only API
The API SHALL require an authenticated Pi owner on every route, returning 401 for a missing or invalid sign-in and 403 for a signed-in non-owner. Session operations use server-level control without per-session ACLs; creation uses the owner's Make permission.

#### Scenario: Non-owner requests a session
- **WHEN** a signed-in non-owner calls an API route
- **THEN** the API returns 403 without performing the operation.

### Requirement: List projects and sessions
The API SHALL list projects and sessions with `workspace`, `name`, `workspacePath`, `folder`, and `activity`. `workspacePath` SHALL contain the workspace breadcrumb previously returned as `path`. An optional single valid project filter on sessions SHALL restrict results to its descendants; invalid filters SHALL return 400.

#### Scenario: Filter by project
- **WHEN** the owner lists sessions with a valid project ID
- **THEN** the API returns sessions under that project and its descendants.

#### Scenario: Report a working folder
- **WHEN** a listed project has a folder default that a new session would inherit, or a listed session has an effective working folder
- **THEN** `folder` contains the complete absolute filesystem path and identifies its machine.

#### Scenario: No working folder
- **WHEN** a listed project has no inherited folder default or a listed session has no effective working folder
- **THEN** `folder` is null.

### Requirement: Create session
The API SHALL create a session at the Pi root or under a valid project using inherited defaults. It SHALL accept a nonblank name of at most 200 characters and an optional absolute folder path on This device; invalid parameters return 400. Creation SHALL require Make permission and return the workspace ID.

#### Scenario: Explicit folder
- **WHEN** the owner creates a session with an absolute path
- **THEN** the session uses that folder on This device, subject to Pi's folder checks.

#### Scenario: Create retry
- **WHEN** creation times out
- **THEN** the result is unknown and a retry can create another session.

### Requirement: Send input
The API SHALL accept nonempty text up to 100,000 UTF-16 code units, a nonempty request ID up to 200 characters, and optional `followUp` or `steer` busy behavior. It SHALL attribute input to the owner and return acceptance, not completion.

#### Scenario: Retry input
- **WHEN** the same request ID is retried after the main conversation changes
- **THEN** it can send twice because deduplication is scoped to a conversation.

### Requirement: Read answers and stop
The API SHALL return state and recent final answers from a search of 1–100 transcript entries, defaulting to 50. It SHALL allow stopping the active run and report whether one was stopped.

#### Scenario: Read recent answers
- **WHEN** the owner requests answers
- **THEN** the API returns bounded recent results, not a request-specific wait or complete transcript.

#### Scenario: Stop idle session
- **WHEN** no run is active when stop is processed
- **THEN** the API reports that no run was stopped.

### Requirement: List effective model settings
Project and session list rows SHALL include provider account identity, official provider type ID, readable provider name, model ID and thinking level, or null when no model is selected. Projects SHALL report inherited defaults for new sessions; sessions SHALL report the effective settings of the main conversation.

#### Scenario: No model selected
- **WHEN** a listed project or session has no model selected
- **THEN** its model settings are null.

### Requirement: Configure model before input
Send SHALL accept an optional model selection and validate it against models available to the session before changing settings or sending. A valid selection SHALL persistently configure the session and its main conversation before input is submitted. An omitted thinking suffix SHALL preserve the effective thinking level; unsupported or unresolvable choices SHALL fail without changes or input.

#### Scenario: Configuration succeeds but send fails
- **WHEN** model configuration succeeds and input submission subsequently fails
- **THEN** the selected model remains configured and the API reports the send failure.

#### Scenario: Invalid selection
- **WHEN** the requested provider, model or thinking level is unknown, ambiguous or unsupported
- **THEN** the API rejects the request without configuring or submitting input.

#### Scenario: Retry without model
- **WHEN** input is sent without a model selection
- **THEN** the API leaves model settings unchanged and preserves existing send behavior.
