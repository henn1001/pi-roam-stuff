# Design

## Context

`store.ts` wakes for exact deadlines with a five-second clock fallback, and treats starts more than one second past due as catch-up. Idle rechecks vary between two and fifteen seconds with a shorter wait near the deadline. The idle worker observes Durable commits under a 35-second lease. Ledger cleanup runs at startup and repeats every minute.

## Goals / Non-Goals

Reduce routine wakeups. Keep existing trigger intervals, session activity rules, authorization, and ambiguous-run recovery. Manual dispatch remains independent of automatic scheduling.

## Decisions

1. **Tick on wall-clock minute boundaries.** Use one shared timeout and recompute the next boundary from the wall clock after each wake. Do not schedule earlier timeouts for individual slots or replay synthetic ticks after sleep. A tick selects due work from the store and preserves each slot's original due time. Keep existing claim and overlap protection. Schedule changes can arm or stop the timer, not start a separate timer.
2. **Use one grace calculation.** Compare the newest unhandled due slot's age at the tick against grace, including equality. Use the same rule for the first opportunity and later recovery. Default new time-based workflows to 12 hours. Remove Off from the editor and reject zero in definition validation. Mark a run at its first eligible tick Scheduled; a later recovery remains Catch-up. The classification is for history, not a separate eligibility rule. Do not infer catch-up from timer callback latency. Defer definite host unavailability to a later tick within grace; do not replay ambiguous work.
3. **Keep observing between idle checks.** Use the shared tick for routine idle rechecks and extend the worker lease to 120 seconds. Preserve commit observation and reset the quiet interval after a real observation gap. Polling alone would miss short activity between ticks.
4. **Scan run history hourly.** Keep a startup pass, direct diagnostic expiry, and pruning on settlement. Overview summaries are cached, so expired summaries can remain visible until the next pass. Do not add a separate expiry timer.

## Risks / Trade-offs

- A normal timed run can start up to one minute after it is due, before additional worker or event-loop latency. Grace uses the tick, not the time at which the worker starts.
- An idle observer may stay attached longer after the last idle workflow stops. The longer lease still expires without further checks.

## Migration Plan

No schedules need migration in this development rollout. Deploy or roll back with the standard plugin reload.
