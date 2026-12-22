## MODIFIED Requirements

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
