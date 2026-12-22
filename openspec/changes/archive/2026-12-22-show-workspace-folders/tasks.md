# Tasks

## 1. List API

- [x] 1.1 Resolve inherited project defaults and effective session folders in list responses, rename the breadcrumb to `workspacePath`, and document the response in the Roam Control README. Run `npm run check` and verify project inheritance, session override, missing location, and project filtering against Pi.

## 2. CLI

- [x] 2.1 Render separate Workspace and Folder columns with width-aware left truncation and remote machine labels. Update the CLI documentation and verify terminal and JSON output with the local HTTP stand-in tests (`python3 -m unittest discover -s test -v` from `packages/roam-control`).

## Workflow follow-up

- Verify against the spec deltas, archive the change, and commit the implementation and archived specs together.
