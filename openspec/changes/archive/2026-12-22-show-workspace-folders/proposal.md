# Proposal

## Why

`pirocli projects` and `pirocli sessions` show workspace breadcrumbs but not the folders where sessions work.

## What Changes

- Show each project's inherited session folder default and each session's effective working folder.
- Label workspace breadcrumbs and folders separately. Shorten long folder paths from the left in terminal tables without hiding the remote machine. Keep paths complete in JSON.
- **BREAKING**: Rename the JSON breadcrumb field from `path` to `workspacePath` in both list responses.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `roam-control/cli`: Show workspace breadcrumbs and working folders as separate columns.
- `roam-control/session-api`: Return the workspace breadcrumb and working folder separately.

## Impact

Roam Control list endpoints and `pirocli` list output. Session creation is unchanged.
