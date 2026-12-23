# Proposal

## Why

Session Automation can send prompts but cannot schedule the context maintenance actions people use in Ctrl+K. A workflow must be able to reset or compact context before a prompt without sending that prompt against the old context.

## What Changes

- Add a reorderable **Run command** action for commands with a server-side adapter. Offer **Compact context** and, when available, **Reset context** in the picker.
- Wait for each command's effect before dispatching the next step. Commands can appear anywhere in a workflow.
- Keep Session Automation independent of Context Reset. Preserve existing prompt workflows and interactive command behavior. Browser-only commands and upstream changes are out of scope.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `session-automation/workflows`: Select and run supported commands with ordered completion and restart recovery.
- `context-reset/conversation-reset`: Provide an optional scheduled reset that uses the same reset operation as the interactive command.

## Impact

Session Automation gains command discovery, configuration, dispatch and receipt handling. Context Reset contributes an optional adapter. Both use the installed Pi Roam and Durable APIs; neither upstream package changes.
