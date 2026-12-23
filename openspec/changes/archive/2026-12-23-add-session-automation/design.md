# Design

## Context

The reference plugin stores one-off and interval schedules, arms one server timer from due rows, and uses `SessionControl.send` for prompt delivery. Its owner rail shows status and opens the schedule sheet. A successful send means admission, not completion. The Discord reference reads live state, inbox and compactions for status; its manual compaction calls a model and is not a reset mechanism.

An executable probe on Pi Roam and Durable 1.10.0 confirmed live-state checks across two real Durable conversations and persistence of terminal generation-task timestamps across a graceful restart. It did not establish exact prompt completion or full-session idle detection across registered subagents and crashes. The reference and repo development dependency target 1.11; qualify the adapted fork on the installed 1.10.0 runtime. A build against the repo dependency does not establish runtime compatibility.

## Goals / Non-Goals

**Goals:** Keep trigger calculation independent of action execution. Put configuration in settings. Use worker-side evidence for idle and prompt completion even if the server retries or has stale activity reports.

**Non-Goals:** A generic action SDK, atomic rollback of an entire action list, native context reset, or unattended replay of Ctrl+K commands. Do not depend on the manual Context reset plugin.

## Decisions

### Fork the reference before extending it

Start from `.ref/pi-roam-automation` at `be4e7e70fc0f2ed88dc0c446ceede2f53ea1a6bd`. Retain the MIT license and attribution. Give the fork its own plugin, tool and storage identities; unrelated installations must not share rows or dispatch each other's schedules. Adapt the fork and its tests to public APIs available in 1.10.0. Keep equivalent one-off and interval prompt behavior instead of rewriting timer and delivery infrastructure. Run the adapted scheduler and integration tests against the installed runtime, using isolated test state.

### Extend the schedule sheet into a settings editor

Store a session ID, enabled state, one tagged trigger, and an ordered array of tagged actions. Replace the single prompt field with editable, reorderable Send prompt rows. Reject other action tags in v1. Expose the editor from session settings through a public contribution; reuse the reference sheet and owner rail for inspection. Use session Configure access for mutation, and preserve the owner-only scope of the cross-session overview. Optional reference agent tools must remain switchable and session-scoped; keep their original one-prompt purpose. A timed run uses plugin authority scoped to its enabled workflow, never the identity of the person who saved it.

### Keep the due timer separate from idle evidence

Reuse the persisted due index and scheduler. Resolve a one-shot delay into an absolute deadline at save time. Calculate cron slots in the configured time zone and use the scheduled instant as the slot identity. Reconcile missed cron or repeating interval slots into at most one catch-up occurrence. After idle has no calendar slots and does not catch up.

The server deadline for idle is a wake-up hint, not proof of inactivity. Track runs and queued input across all conversations, plus active or ready compaction and other Durable-managed agent work. Investigate Durable commit observations, task records and transaction-scoped reads of conversation records, live state and inboxes. On Pi Roam 1.10.0, aggregate `WorkerBusy` does not distinguish a sleeping provider-cache timer from an active refresh. Exclude both from idle detection: neither interrupts nor restarts the countdown. A separate 1.10.0 probe found asynchronous `onRunEnd` extension hooks in flight while `Harness.wake()` reported inactive and `Harness.inspect()` returned no tasks or submissions. V1 also excludes extension work outside Durable from the countdown. A Durable-managed task created by such a hook still counts as tracked work. Do not use `WorkerBusy` alone or let either exclusion mask concurrent Durable-managed work. The server's UI status is asynchronous, and its displayed timestamp is the last top-level message, not the idle boundary. Terminal task timestamps persist but are not proven to timestamp every run boundary. A plain poll can miss a short run between checks. For each idle workflow, persist the current eligibility cycle and occurrence state. Reserve at most one occurrence per cycle; retries of its check do not create a new occurrence. Once the occurrence settles, start the next full interval from the later of settlement and the point at which the session is idle. If it stayed idle, use settlement. Any tracked activity interrupts the countdown; its origin is irrelevant. The 1.10.0 probe found detached Durable tasks with indistinguishable records whether initiated by a workflow hook or an independent request, so do not depend on causal attribution. After a restart, reconcile the outstanding occurrence before re-arming; wait a fresh full interval if idle continuity is uncertain. Do not accumulate occurrences while busy, in flight, or offline. `observeCommits()` reports stored commits, so qualify coverage of short and buffered transitions, queued work, conversation lifecycle and Durable-managed background work before enabling After idle. If coverage cannot be established, report the blocker rather than treating main-only or last-message inactivity as sufficient.

### Pin and journal each occurrence

Persist the occurrence identity, target session and conversation, and action snapshot before dispatch. Allow one in-flight occurrence per workflow. Correlate each action with a stable occurrence/action request ID. The public `SessionControl.send` contract supports an explicit conversation, plugin attribution, follow-up and request-ID deduplication, but returns no receipt. `SessionControl.answer` does not correlate a final answer to that request. Qualify a public worker path that retains or recovers the Durable submission receipt and observes its terminal state (`done` or `unanswered`); `queued` and `placed` are not completion. Do not rely on the internal request-ID prefix. Do not infer completion from the most recent final answer or rely on replay of `onRunEnd`. If recovery cannot resolve a dispatched step, record unknown and stop instead of replaying the step against this or another conversation. If an earlier action took effect, leave it in place.

### Leave unattended plugin actions to an explicit future contract

In the installed build, `src/api/v1/web/command-scope.ts` binds `useCommand` handlers to mounted browser scopes. A command ID identifies a UI command, not a headless target, and its result is not a durable completion receipt. Source inspection found no public server or worker dispatcher for arbitrary Ctrl+K commands. In this repository, `packages/context-reset/web.tsx` binds reset only when the relevant main pane is shown and the person has Configure access. `packages/context-reset/worker.ts` explicitly requires a signed-in person. The scheduler must not impersonate that person, invoke the browser handler, or assume a pending reset means completion.

If another plugin opts into unattended execution later, require typed arguments, explicit unattended authorization checked for the target, a pinned target, and support for request deduplication and durable completion. The owning plugin must enforce its own guards and define when its action has finished. No such integration is promised in v1.

## Risks / Trade-offs

- **Reference APIs can differ from installed APIs** → Document missing or changed APIs, how the fork adapts them, and any behavior that remains blocked. Test timer dispatch, worker wake-up, exact prompt completion and full-session idle on 1.10.0. Do not patch upstream, skip safety checks, or claim untested compatibility.
- **Durable idleness cannot be reconstructed after every crash** → Prefer a fresh full interval over an early idle-triggered run; never use uncertainty to reopen an outstanding occurrence or replay an elapsed interval.
- **Restart between dispatch and bookkeeping** → Reconcile against stable IDs and committed markers; stop on an unknown result rather than duplicating an action.
- **Prompt sequences do not reserve the conversation** → Other inputs can arrive between steps. Correlate each step to its own submission, not the next transcript answer.

## Migration Plan

Install the fork as a separately switchable plugin and enable workflows explicitly in settings. Do not import schedules from a separately installed reference plugin. Disable either copy's schedules before configuring equivalent workflows in the other to avoid duplicate runs. Disable the fork to stop future dispatch; submitted prompts are not rolled back.
