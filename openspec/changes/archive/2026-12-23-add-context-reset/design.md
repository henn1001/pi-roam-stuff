# Design

## Context

The installed Pi Roam exposes `SessionHarness` and `admitBySessionAccess` through its public worker API. The built-in Debug plugin demonstrates a session-hosted remote with a Configure tick and resolves a conversation against that session’s Durable harness. This is a precedent, not a dependency on Debug. `AgentConversation` has a Configure-protected compaction method but no reset method. Roam Control’s owner-only API does not enforce per-session permissions and is not used.

Durable `Conversation.reset(handoff, context)` admits a passive `pi.reset` write. The entry points its context head at itself and carries the handoff string as a model-facing user message. The write does not submit user input or independently start a model turn. An idle conversation with no queued work places it immediately. A busy conversation or one with pending work can queue it. When an idle boundary has queued user inputs, admitting the write can also place those inputs and start their turn. At a boundary Durable places writes before selected user inputs, even when an input was queued first; each group retains its order. The call resolves after admission without a submission receipt; `whenBusy: "reject"` applies to input, not resets.

## Goals / Non-Goals

- Use public APIs and the existing reset entry and history tools. The reset note does not independently start a model call; a previously queued input can start a turn when Durable processes a boundary. No new transcript format.
- Keep the implementation inside this repository. Do not patch Durable or Pi Roam’s built-in plugins, or provide an atomic idle-only guarantee.

## Decisions

### Bind the command to the conversation in scope

Declare the **Context reset** plugin in `packages/context-reset/plugin.json` with manifest name `henn1001.context-reset`. Generate the **Reset context** command ID with `plugin("henn1001.context-reset").id("reset-context")`, which yields `henn1001.context-reset.reset-context`.

Use a public transcript composer contribution and `useCommand` in the composer’s command scope. Verify that the composer’s explicit conversation is the session’s main conversation before registering the command; fail closed if the target or scope is uncertain. Do not offer the action from a subagent or unrelated view. Qualify these boundaries, including narrow layouts, on an isolated host. The `SessionParts` side-command hook is unsuitable: the session frame supplies the main conversation even when a subagent pane has focus.

Use the conversation’s public feed state where it exposes a reliable busy signal. Omit the handler when the target is known to be busy or a request is in flight. On the inspected host, `useCommand` with no handler removes the binding; it does not supply a disabled row. Do not add a host hook for a visible disabled row or substitute session-wide activity for conversation state. Selecting the command opens Pi Roam's confirmation sheet; cancelling submits nothing and leaves the draft unchanged.

### Admit a reset through a plugin-owned worker action

Host a plugin remote on `Session({ session })` with its reset method under a Configure tick and admission through `admitBySessionAccess`. The target is the pair of session and conversation key. Keys are session-local and can be reused across sessions; resolve the key only in the specified session’s harness. Check that the caller is a signed-in person, the session harness is available and not closing, and the explicit conversation key resolves to the session’s main conversation in that harness. Reject non-main targets. Do not use a privileged caller in place of the person. The worker resolves the effective configured note for the session; the client supplies no note text. If the setting is unavailable or cannot be resolved, refuse the reset instead of silently using a different note.

Use `Conversation.submit` to admit the equivalent passive `pi.reset` write: `head: "self"` and the effective note as a timestamped user-model message. Retain the returned submission handle. Verify equivalence with `Conversation.reset`, including no model call when no input is queued and the behavior of a boundary with queued inputs. Do not wait for idle before making the request as a substitute for an atomic check. If a send starts a run before the reset reaches Durable, the write can queue and take effect at the next boundary.

### Configure the note by place

Add a place-scoped configuration kind with a seeded global default equal to the original fixed note. Follow Pi Roam's normal settings, permission and override conventions: project and session settings can override the nearest ancestor; removing an override restores inheritance. Resolve the nearest applicable value on the session worker, subject to the normal holding and access rules. Test changes and overrides in an isolated host, including separate projects and sessions, and fail closed if the effective value is unavailable.

### Distinguish admission from placement

Admission does not prove that the write landed. Read the returned submission’s own status and show completion only when it confirms that submission was appended. Qualify receipt attribution, including when a second device submits the identical note. If placement cannot be established, report that the request was accepted and may still be pending; do not show the completion confirmation or retry automatically.

## Risks / Trade-offs

- **The menu or worker can see stale activity** → Document that an accepted reset can take effect after the run has started. Do not retry an admitted reset automatically.
- **The public menu hook may not cover every transcript layout** → Qualify supported layouts on an isolated host; omit the action where either the conversation or its command scope cannot be resolved safely.
- **Agents may lack the history tools** → Preserve normal availability and permissions. Qualify an installation with the history tools enabled; a reset must not grant tools disabled by policy.
- **A reset is not deletion** → Keep the original transcript. Disabling the plugin removes the command; it does not undo placed resets.
