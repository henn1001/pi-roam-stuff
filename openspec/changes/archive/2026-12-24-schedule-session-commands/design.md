# Design

## Context

The checkpoint implementation in `881cb4b` has an ordered workflow runner. It journals each step, persists a prompt or command receipt, and waits for the effect. The intended use is standalone scheduling, and no existing workflow data needs to be preserved.

## Goals / Non-Goals

- Dispatch one configured action into an existing session without a browser. Preserve the timed triggers. Re-arm After idle only on new main-conversation input or Continue.
- Preserve the authority and target checks for unattended execution. Do not add a dependency between plugin enablement switches.
- Do not sequence actions, monitor their effects, or coordinate separately scheduled actions. Do not change upstream or the interactive compact and reset commands.

## Decisions

### Store one action and one dispatch marker

Replace the action array with a single tagged action. Remove step indexes, per-action progress, and reorder UI. Keep timed trigger calculation and existing schedule management. Use a single dispatch operation instead of an action loop.

Before invoking the worker, durably claim the occurrence and record dispatch intent. Snapshot the action and pin the main conversation for that attempt. Never look up a different target if the pinned conversation is no longer main. On admission, record **Accepted** and settle the occurrence. A definite refusal records **Failed** or **Skipped**, with the reason. If the scheduler loses the admission result, record **Unknown** on recovery and advance the schedule as appropriate without redispatching that occurrence. The marker is conservative: a crash just before the call can also produce Unknown. Do not persist a Durable receipt or retry to resolve the ambiguity.

A one-shot is done after its dispatch outcome. A timed recurring schedule computes its next slot using the existing trigger rules.

### Re-arm After idle on new main-conversation activity

A new idle schedule waits a full quiet interval. When the scheduler claims an idle occurrence, persist the latest eligible input or Continue observed by the worker as the schedule's re-arm watermark. A newer eligible submission re-arms it. Use the same full-session idle observer to start the next interval only after all tracked work is quiet. Continue checking while the schedule waits for a new submission; a timer wake does not re-arm it.

The worker observes Durable input and Continue submissions for the main conversation. Tag After idle prompt admissions so they never re-arm any idle schedule. Passive writes, compaction, and other background work are not re-arm signals. Tracked work still interrupts the quiet interval, regardless of origin. Do not monitor action completion or use receipt polling to infer activity.

Keep the watermark across server and worker restarts. If observation is interrupted, restart any pending quiet interval and require observed evidence of new activity before re-arming; do not infer activity from the restart. Preserve the existing schedule table history and append a schema version. An existing idle schedule that already fired in its current idle cycle starts waiting for a new eligible submission.

### Keep the worker path admission-only

Keep the versioned registry for its data-only catalog and dispatch, so enabling either plugin alone still works. Remove its reconciliation route and adapter method. Resolve a stable adapter ID and version in the target worker; revalidate bounded arguments. Refuse a missing provider without deleting the saved action. Keep that action visible and removable or replaceable. Do not invoke arbitrary Ctrl+K callbacks or addresses supplied by settings.

- **Send prompt:** Submit as the plugin, with follow-up delivery when busy. Do not watch for a model turn or write run-end markers.
- **Compact context:** Invoke the worker compaction API with optional instructions. Return Accepted when it admits the task, without waiting for the summary, checking its submission, or interpreting no-op results.
- **Reset context:** Use the shared target check, effective note lookup, and passive write. Return Accepted when the write is admitted. Keep the person-only RPC and its existing placement notice separate.

Settings require Configure and explicit confirmation before enabling a new reset action. Check the target belongs to the worker's session and is still its main conversation before dispatch. The scheduled path is server-only and does not use a stored person's credentials.

## Risks / Trade-offs

- Accepted can precede a later failure, queued placement, or no-op. Views and docs must not present it as a context change or a completed turn.
- A timed occurrence can start while work accepted by an earlier occurrence is still pending. After idle is the option for starting maintenance in a quiet session, not a way to sequence independent schedules.

## Migration Plan

Do not migrate the development-only multi-action definitions, journals, or receipt schemas, and do not provide downgrade compatibility. Keep unrelated agent schedule tools and Context Reset settings out of this change. The Git checkpoint retains the ordered implementation if it is needed for reference.
