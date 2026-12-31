# Automation

**Status:** Research (re-scoping shipped plugin)

## Problem and direction

Today, [Automation](../../packages/automation/README.md) supports **Send prompt**, **Compact context**, and **Reset context** in existing sessions. Compact and Reset exist mainly because bot sessions needed an idle rollover timer to avoid stale prompt-cache writes.

Once idle context reset moves into the dedicated [Bots plugin](bots.md), Automation should stay small and composable:

- **Send prompt** — deliver a prompt to the session.
- **Run bash command (+ args)** — execute a command on the session's host machine (which can invoke arbitrary operations, including [Roam Control](../../packages/roam-control/README.md)).

## What the plugin should offer

### Triggers

- One-shot delay (in X minutes/hours).
- Fixed interval (every X minutes/hours).
- Calendar presets (hourly, daily, weekdays, weekly) with explicit time zone.
- Cron expression.
- Idle trigger (after X minutes of session inactivity).

### Actions

- **Prompt** — send text to an existing session.
- **Bash command (+ args)** — run a configured command and arguments on the machine where the target session runs, with timeout and captured exit code/stdout/stderr outcome.

### Management and safety

- **Start paused** — new automations do not fire until explicitly enabled.
- **Pause / resume / run now** — manual runs must be distinguishable from scheduled runs in history.
- **History** — record trigger time, action type, operational outcome (dispatched, skipped, failed, timed out), and link to the target session transcript.
- **Permission checks at dispatch** — check current session/machine authorization on every run; revoked access, disabled tools, or deleted targets produce a visible failure rather than ambient owner execution.
- **Restart recovery** — persist schedules and occurrences separately; do not duplicate submissions when the server restarts near a due time.
- **No overlap** — do not stack concurrent runs of the same automation; record a busy skip instead.

## Out of scope

- **Compact context / Reset context** — move to [Bots](bots.md).
- **Arbitrary `Cmd+K` UI commands** — use a bash command calling Roam Control or a dedicated plugin API instead.
- **Shell prechecks / RRULE / notifications** — defer until a concrete workflow needs them.

## Separate question: fresh-session schedules

[Orca scheduled automations](https://orca.dev/docs/cli/automations) run fresh isolated sessions/workspaces per occurrence instead of targeting an existing session. For Pi Roam, targeting an existing session covers current needs; fresh-session runs (creating a new scoped project session per occurrence) remain a separate future option.

## Open questions

- For **bash command (+ args)**, should commands run via argv array (no shell interpolation) or a shell command string? Should stderr/output be posted to the session or kept only in automation run history?
- When an automation is tied to a session whose machine changes or goes offline, should it fail visibly or wait until the machine returns?
- Which daylight-saving policy applies to calendar/cron triggers (skip vs. run once on DST gap/overlap)?
- Does anything besides Bots still rely on **Compact context** or **Reset context** in Automation?
