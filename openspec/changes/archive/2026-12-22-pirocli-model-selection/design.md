# Design

## Context

`server.ts` already resolves inherited project folder defaults and the main agent's effective conversation location. `SessionControl.send` accepts no model override. Agent model configuration is separate from input submission. The CLI forwards list JSON and formats terminal rows.

## Goals / Non-Goals

**Goals:** Use the session's available provider catalog and effective settings for resolution, validation and display.

**Non-Goals:** Fuzzy model matching, a separate thinking flag, per-message ephemeral settings, or transactional configure-and-send.

## Decisions

- Return a nullable model object containing provider identity, model ID and thinking. Resolve project choices from nearest defaults and session choices from the main conversation, falling back to the agent default. Include the provider account identifier, readable name and official provider type ID so duplicate accounts remain distinguishable. Display the provider type ID in terminal lists.
- Pass the optional `--model` string through the send API; resolve exact IDs against providers available in the target session. A provider qualifier matches the official provider type ID (for example `github-copilot`), not a display name or account UUID. Reject multiple matches rather than guessing. Parse an optional trailing thinking suffix and validate it against the chosen model's supported levels. When no suffix is present, preserve the effective current level; if no current level exists, fail explicitly instead of inventing one.
- Fetch the selected model's full definition from `SessionModels.definition`, validate the fields needed for thinking-level selection, and use `@earendil-works/pi-ai`'s `getSupportedThinkingLevels`. Declare pi-ai as a direct dependency rather than relying on a transitive installation. Reject malformed definitions before mutation.
- Validate all request and selection fields before mutating. Configure both session default and main conversation using the session configuration mechanism, then submit through `SessionControl.send`. Configuration is persistent, not scoped to the submitted input. Pin or verify the main conversation for configuration and submission where the API allows it; avoid silently applying to one conversation and sending to another.
- Keep no-option sends unchanged. Existing request-ID deduplication remains input-scoped; it does not make the configuration step transactional or exactly-once.

## Risks / Trade-offs

- [Concurrent sends or UI changes can race with configuration] → Document the non-atomic sequence and test observable behavior; do not claim isolation.
- [A busy run may use the new model on its next request] → Document this consequence alongside `--when-busy`.
- [Configuration succeeds but send fails or times out] → Report the error without rollback; document persistent side effects and retry semantics.
- [Pi's model choice validation does not itself check thinking support] → Validate offered levels explicitly before configuration; test unsupported and missing levels.
- [Multiple accounts can use the same provider type] → Include stable provider identity in JSON and reject ambiguous type-qualified choices.
