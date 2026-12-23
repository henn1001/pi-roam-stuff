# Tasks

## 1. Fork adaptation and installed-runtime qualification

- [x] 1.1 Import the pinned source with its MIT notice and provenance under a distinct plugin ID and storage/tool identities. Adapt it and its tests to public APIs in the installed Pi Roam 1.10.0 runtime. Verify repo discovery, enable/disable, and distinct schedule state on that runtime; document API differences, adaptations and any remaining blockers.
- [x] 1.2 Qualify public settings contribution, Configure admission, server-to-session-worker wake-up, and pinned prompt submission/completion on the installed runtime. Test that the exact Durable submission can be retained or recovered after restart when unrelated traffic is present. Document unsupported paths; do not infer completion from an unrelated answer.
- [x] 1.3 Qualify full-session activity evidence on the installed runtime. Exercise stored-commit observation, short runs, real subagents, other top-level conversations, conversation creation, active or ready compaction, queued input and observer gaps. Check that provider-cache maintenance and asynchronous extension hooks outside Durable do not count as activity or mask concurrent tracked runs, queued input or compaction. Confirm that detached Durable tasks count while active or ready regardless of origin. If coverage cannot be established, report After idle as blocked rather than weakening the idle definition.

## 2. Workflow settings and time triggers

- [x] 2.1 Extend the reference schedule store and settings sheet with the session-scoped trigger and action list. Test creation, editing, prompt reordering, rejection of unsupported action types, pause/resume/remove, and denial for a caller without Configure. Document where to configure workflows and how the optional agent tools and owner overview are scoped.
- [x] 2.2 Extend due-time calculation for cron with IANA zones and one-shot delays while retaining intervals. Test daylight-saving gaps and folds, downtime catch-up, archived/removed sessions, and a run with the browser closed. Document time zone and catch-up behavior.

## 3. Ordered execution and activity

- [x] 3.1 Persist occurrence and step state with stable request IDs, pinned target and action snapshot. Test same-workflow overlap prevention, edits during an occurrence, no redirection after a main switch, and recovery between step dispatch and outcome recording.
- [x] 3.2 Implement Send prompt with plugin attribution, follow-up delivery, and completion correlation. Test that admission alone does not advance the action list, that failed/stopped turns stop it, and that a duplicate wake or ambiguous restart does not resend a prompt.
- [x] 3.3 Implement recurring After idle using worker activity evidence and persisted occurrence state. Test a fresh full interval after settlement for both workflow-generated activity and continuous idle, interruption by brief runs, subagents, queued input and Durable-managed work, and no overlap or idle backlog across restart. Verify provider-cache maintenance and untracked asynchronous hooks do not interrupt the countdown. Document both exclusions and restart reconciliation.

## 4. Outcomes and integration

- [x] 4.1 Connect outcomes to settings and the overview. Test two distinct prompts, that the second waits for the first prompt's turn, and that it is not sent after a failed, stopped, or unconfirmed turn. Verify audit reporting sends no extra model input.
- [x] 4.2 Run `npm run check` and the adapted fork's scheduler and end-to-end tests using the installed Pi Roam 1.10.0 runtime and isolated test state. Validate single-prompt and multi-prompt workflows, cron and After idle, reload and crash recovery, and archived-session handling. Record the tested runtime and any compatibility gaps.
