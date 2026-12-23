# Proposal

## Why

People need to automate work in existing Pi Roam sessions without asking an agent to create every schedule. A settings-based trigger and action list lets them run prompt sequences at set times or after the session becomes idle.

## What Changes

- Add an independently enabled Session Automation plugin based on a pinned fork of the reference automation plugin. Reuse its scheduler, prompt delivery and owner overview.
- Configure each workflow for one existing session, primarily through settings. **When** selects cron with a time zone, a one-shot delay, a repeating interval, or a recurring delay after the session is fully idle. The idle trigger starts a fresh interval after each occurrence settles and the session is idle again; it does not wait for independent input or accumulate missed runs. **What** is a nonempty, ordered list; **Send prompt** is the only action type in v1.
- Wait for each prompt's turn to complete before sending the next. Stop if a step is skipped, fails, or cannot be confirmed.
- Exclude native context reset, arbitrary Ctrl+K command invocation, terminal commands, session creation, cross-session targets, and a configurable maximum run count. Leave the separate manual Context reset plugin unchanged. A future plugin action would need a supported unattended interface.

## Capabilities

### New Capabilities

- `session-automation/workflows`: Configure triggers and ordered actions for existing sessions, run them durably, and inspect outcomes.

### Modified Capabilities

None.

## Impact

Adds `packages/session-automation/` under a distinct plugin ID. Adapt and qualify the fork on the installed Pi Roam 1.10.0 runtime. Uses public server and worker APIs; no changes to upstream Pi Roam or Durable.
