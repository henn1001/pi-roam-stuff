## ADDED Requirements

### Requirement: Working folders in terminal lists
The project and session tables SHALL label the workspace breadcrumb `Workspace` and the working folder `Folder`. The folder display SHALL identify the machine for a remote folder.

#### Scenario: Long folder path
- **WHEN** a folder path does not fit in the terminal column
- **THEN** the CLI shortens it from the left with a leading ellipsis, retaining the path suffix and any remote machine label.

#### Scenario: No working folder
- **WHEN** a project or session has no folder location
- **THEN** the CLI displays `—` in the Folder column.
