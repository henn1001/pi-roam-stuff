# Design

## Context

`packages/session-automation/workflow-runner.ts` already journals dispatch, saves a prompt receipt, and waits for that prompt's run to finish. `packages/context-reset/worker.ts` submits a passive reset write and reads its receipt, but the interactive RPC returns only `placed` or `pending`. Pi Roam's built-in Compact context command reaches Durable's `Conversation.compact()`. The installed API exposes the resulting task ID, task outcome, and any summary write receipt.

## Goals / Non-Goals

- Reuse the occurrence journal and session worker rather than start another runner.
- Allow command adapters from the scheduler, the original command provider, or a separate integration plugin. Session Automation must not import or require Context Reset.
- Order workflow actions without locking the session. Do not replay Ctrl+K browser callbacks, change upstream, or promise isolation from people and other workflows.

## Decisions

### Use a worker-side contribution registry

Use Pi Roam's versioned plugin registry API for the command adapter contract. An adapter contributes a stable namespaced ID, a label, a bounded argument description and validator, and dispatch and reconcile functions. Expose data-only descriptions to the settings editor through the authorized settings route; resolve handlers in the target session worker at execution. Store IDs and validated arguments, not functions, UI state, or an executable RPC address supplied by the user. Revalidate at dispatch so provider or schema changes cannot invoke a different action silently. Treat missing providers as unavailable; keep the saved action visible and removable.

Compaction is a scheduler-owned adapter over public worker APIs. Context Reset contributes its own adapter through the shared contract. Loading the contract is not a request to enable either plugin. Verify cross-plugin registry identity and discovery with each plugin enabled alone and with both enabled. This avoids both a hard dependency and a generic remote-call interface that could bypass the command's intended admission rules.

### Confirm effects, not admission

Keep the prompt path unchanged. Extend the occurrence journal with a tagged command receipt containing the adapter identity and durable reference. Journal dispatch before invoking the adapter, persist the receipt, then reconcile that reference before advancing. Preserve the pinned conversation and action order. Reconciliation is read-only and can resume after a restart. Missing evidence is not permission to retry; stop as unknown if the original dispatch cannot be reconciled. Terminal failure, skip, and unavailable outcomes also stop the occurrence.

- **Compact context:** call `Conversation.compact()` with the optional instructions. Use the resulting task ID to read its terminal outcome. A placed entry is complete; a queued summary requires that exact submission to settle as placed. A completed result with neither an entry nor a summary submission is a no-op, not evidence that context changed. Aborted or failed tasks cannot advance the workflow. Do not call or copy the upstream palette component.
- **Reset context:** factor out the worker's target checks, effective note lookup, and passive write. Keep the existing person-only RPC and Ctrl+K confirmation; add a separate scheduler entry through the server-only command worker. Return the write's submission ID to the runner. A pending write blocks later steps; only placement completes the action. Never accept arbitrary reset note text from the workflow.

### Keep authorization at configuration and execution boundaries

Require Configure on the session to manage workflows. Confirm unattended reset in settings before a workflow starts using a newly added reset. At execution, use the admitted scheduler route, not a stored person's credentials. Resolve the conversation only within the worker's session and refuse dispatch if the pinned main has changed or the session has ended. The scheduler does not add a per-action idle gate: existing triggers determine when to start and Durable determines when a queued write can be placed. The ordering guarantee covers dispatch of later workflow actions, not external inputs already queued in the session.

## Risks / Trade-offs

- A worker can stop after admission and before the ID is recorded. Preserve the existing conservative unknown outcome rather than attempting a second side effect.
- A timed command can remain pending while Durable is busy. Show the occurrence as in progress; recommend After idle for maintenance that should start only when the session is quiet.
- The source paths and types are verified against the installed runtime, not a completed integration. Exercise the registry and receipt lifecycle in an isolated runtime before claiming release support.

## Migration Plan

Preserve existing prompt definitions and in-flight prompt receipt decoding. Verify that upgrade can resume a prompt-only occurrence. Upgrade the schedule table and its command-bearing JSON columns using a forward migration. In-place downgrade is not supported. Disabling a provider does not retract commands already admitted by Durable.
