# Proposal

## Why

Starting over with the model currently means leaving the conversation or asking the model for a handoff. A person should be able to clear the model’s active context while keeping the same conversation and its earlier messages.

## What Changes

- Add an independently enabled **Context reset** plugin with one **Reset context** action (`henn1001.context-reset.reset-context`) in the main conversation’s Ctrl+K command menu. Do not offer it in subagent or unrelated views. The action asks for confirmation, but no text. Where the public APIs expose conversation activity, make it unavailable while the target is known to be busy.
- Reset the main conversation’s model context to a configurable history note as a passive write. Provide an editable global default and project and session overrides in Pi Roam’s usual Settings. Keep the transcript and confirm that earlier messages remain after placement. A reset that races with a run can take effect at the next conversation boundary; existing queued inputs can start a turn when that boundary is processed.
- Do not add a slash command, reset counter, or model-generated summary.

## Capabilities

### New Capabilities

- `context-reset/conversation-reset`: Reset the main conversation’s model context from the command menu without deleting its transcript or submitting a user message.

### Modified Capabilities

## Impact

Adds the `henn1001.context-reset` plugin under `packages/context-reset/` using public Pi Roam and Durable APIs. Pi Durable, Pi Roam’s built-in plugins, Roam Control, and its CLI are unchanged.
