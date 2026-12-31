# Design

## Context

This records the implementation already in the working tree. The previous plugin could schedule command adapters and kept only the latest occurrence outcome. The existing prompt delivery path and trigger rules remain the basis for scheduled prompts. The runtime baseline is Pi Roam 1.10.0 without upstream changes.

## Goals / Non-Goals

- Preserve existing prompt schedules and distinguish prompt admission from completion.
- Keep unattended shell authority separate from session Configure and prompt-only agent tools.
- Do not sandbox arbitrary Bash, migrate command jobs to prompts, or promise transcript deep links.

## Decisions

1. **One host-bound precheck path.** Use Pi Roam's host execution API on supported Linux local and SSH hosts. A server-local fallback would run against a different account or folder. Bind approval to the authorizer, target, command, and timeout. Revalidate before launch and again before prompt dispatch. Test uses the current draft and does not enter the scheduler's dispatch path.
2. **Persist intent before side effects.** The run ledger records the source, pinned target, occurrence phase, and outcome independently of the transcript. Write launch and dispatch intent before calling the respective worker. Resolve ambiguous interruptions as Unknown instead of assuming idempotence. Keep only definite pre-launch unavailability eligible for catch-up. Derive the next recurring slot from the original cadence; manual runs do not consume it.
3. **Separate summaries and diagnostics.** Expose bounded run summaries in the overview. Store capped stdout and stderr separately and restrict them to authorized owners. A prompt gets no precheck output. Use the pinned conversation reference and Open session instead of implying an exact transcript location.
4. **Reuse one editor.** Coding and session Settings use the same editor. Keep New automation above both overview tabs. Use in-app confirmation sheets and a dismissible filter popover instead of browser dialogs and persistent disclosure controls.

## Risks / Trade-offs

- A Bash command can access files and the network. State this before authorization, recommend read-only checks, and do not claim timeout cleanup covers detached descendants.
- A lost SSH reply cannot prove the command did not start. Unknown deliberately sacrifices delivery rather than replaying the check or sending an unverified prompt. The loopback smoke test covered the SSH worker path, not full scheduler-to-SSH integration.
- Changing a recorded cell schema in place breaks Durable's table fingerprint. Preserve the original `StoredOccurrenceV1` schema and migrate the occurrence JSON cell to version 2 instead.

## Migration Plan

Delete scheduled Compact and Reset jobs before deploying. No command job conversion or review UI is provided; the scheduler refuses leftovers. Keep existing prompt definitions, state, and default catch-up behavior. Upgrade the occurrence cell in place and start collecting run history without synthesizing old runs from the previous outcome summary. Interactive Compact and Reset need no migration.
