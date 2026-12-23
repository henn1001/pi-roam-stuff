# Proposal

## Why

Application launchers currently require a host JSON file. Pi settings provide a more accessible configuration path while the file remains useful for existing installations.

## What Changes

- Add owner-controlled global, project and session settings to configure launcher lists and file inclusion.
- Resolve the entire list in priority order: session setting, nearest project setting, enabled JSON file, global setting, then the existing VS Code default. Do not merge lists.
- Preserve validation, launch authorization and the existing file behavior.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-launcher/launching`: Configure launchers in Pi settings and define source precedence.

## Impact

The app-launcher server, configuration UI, tests and README change. Existing JSON files take precedence over global settings unless disabled; scoped settings take precedence over the file.
