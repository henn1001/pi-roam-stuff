# Automation

Automation schedules prompts in existing Pi Roam sessions. Enable the plugin from this repository's plugin source. It targets Pi Roam 1.10.0 and uses a separate plugin ID and schedule store from the [reference automation plugin](https://github.com/badlogic/pi-roam-automation), forked at `be4e7e70fc0f2ed88dc0c446ceede2f53ea1a6bd` under the MIT license. It does not import the reference store or data from the former `henn1001.session-automation` plugin. The former data remains in place; schedules are not migrated. Disable duplicate schedules before enabling equivalent ones in this fork.

## Configure a workflow

1. Owners open **Automations** from the Coding sidebar, then select **New automation** and choose an existing session. The session supplies the host and working folder. The **Automations** and **Runs** views have separate search and filters; select a row to open its details.
2. Enter a prompt and choose a preset (Hourly, Daily, Weekdays, or Weekly), delay, custom interval, cron, or idle trigger. Hourly uses a 60-minute interval; the calendar presets use local time in the selected time zone.
3. Select **Save paused**, then **Resume** to enable the schedule. **Pause** prevents new automatic runs. **Run now** works while paused, bypasses the precheck, and does not move or consume the scheduled slot. Deleting a schedule stops new runs; it cannot withdraw an accepted prompt.

You can also open a session's **Settings → Automations** to manage its workflows. Session Configure grants prompt-only management. Only a Pi owner with Use on the target machine can configure, test, or enable a precheck. Agent tools remain prompt-only. Disabling **Settings → Agent tools → Automation tools** does not stop schedules.

![Automations overview listing active, paused, and done schedules grouped by state](docs/automations.png)

![New automation split editor with weekly schedule, time zone, missed-run grace, and optional precheck](docs/editor.png)

**Before upgrading:** Delete scheduled Compact and Reset jobs. The new scheduler refuses any leftover command schedule. Interactive Compact and Reset stay available.

| Trigger | Behavior |
| --- | --- |
| Once after a delay | The save time plus the configured minutes gives one absolute deadline. |
| Repeating interval | Uses minutes from the schedule's deadline. If several slots pass during downtime, runs at most one catch-up and then schedules the next future slot. |
| Cron | Five numeric fields: minute, hour, day of month, month, day of week (0 or 7 is Sunday). Supports lists, ranges, and steps on ranges or `*`. Use an IANA zone such as `Europe/Vienna`. A missing local minute is skipped; a repeated minute uses the earlier instant only. |
| After idle | Waits for continuous idle across all conversations. Runs once per idle period. New main-conversation input or Continue re-arms the schedule; an After idle action cannot re-arm it. |

Active runs, queued input, and active or ready Durable-managed work, including subagents and compaction, interrupt idle regardless of origin. Sleeping timers, provider-cache maintenance, and asynchronous extension hooks outside Durable do not. Background work can interrupt the countdown without re-arming it. A restart or observation gap resets the countdown, not the re-arm requirement. Activity during a gap may go unobserved. Interrupted dispatch reports **Unknown** and is not retried.

## Delivery and outcomes

The server checks for due schedules at each full minute while automatic work is enabled. A slot due at `00:01:05` can first run at `00:02:00`; it keeps `00:01:05` as its recorded due time. At each tick the scheduler considers only the newest unhandled slot for each time-based schedule. Grace is measured from the original due time: with **1 minute** of grace, this slot is eligible at `00:02:00` but expires at `00:03:00`. The minimum grace is **1 minute** and the default is **12 hours**. Paused recurring schedules do not accumulate missed slots. After idle is checked on the minute tick and has no catch-up.

The scheduler skips archived sessions. Prompts are attributed to the plugin and queue as follow-ups when the conversation is busy. A run pins the main conversation and does not redirect to a different one if the target changes. A one-shot ends when its scheduled attempt settles; manual runs are separate. Recording an outcome sends no extra model input.

| Outcome | Meaning |
| --- | --- |
| Accepted | Pi Roam admitted the prompt. It may still be queued. |
| Skipped | A precheck did not pass, the target changed, or the scheduled slot was no longer eligible. |
| Failed | A definite refusal prevented dispatch. |
| Unknown | The scheduler cannot confirm the result of a precheck launch or prompt admission. It does not replay that attempt. |

**Runs** shows scheduled, catch-up, and manual attempts, with the reason and available timing details. Only one run per automation may be in precheck or dispatch at a time; a manual request during that window returns Busy, and a timed slot due while running settles as **Skipped · Busy**. History is separate from the session transcript. Automation retains up to 200 settled runs per automation for 30 days, including runs from deleted automations while their sessions exist. Cleanup runs at startup and hourly; cached summaries can remain visible until the next pass. Diagnostics expire after 30 days regardless of cleanup. Breadcrumbs connect the overview, automation details, and run details, with **Older** and **Newer** links between runs of the same automation. List views support arrow keys, Enter to open details, and Escape to return.

![Runs overview showing scheduled and catch-up attempts with source, timing, and outcome](docs/runs.png)

![Run detail view with outcome, scheduled and actual start times, elapsed time, conversation link, and precheck diagnostics](docs/run-detail.png)

## Precheck

A precheck is an optional Bash command that gates an automatic prompt. For example, `test -f ./review-needed` only sends the prompt when the marker exists. Exit `0` passes; nonzero, timeout, or a launch error prevents the prompt. Default timeout: 60 seconds. **Test precheck** runs the draft command after confirmation; it does not send a prompt or change the schedule. **Run now** bypasses the check.

Prechecks run noninteractively on supported Linux machines (This device or a configured SSH host) in the session's working folder. They run as the machine's configured account with a clean environment and access to that account's files and network. Use read-only checks. This is not a sandbox: a timeout stops the command's process group, not services or children that detach. Do not detach or start services. The scheduler never falls back to a different machine. A lost reply after submission can mean the command ran; the scheduler records **Unknown** and sends no prompt.

Approval binds the command and timeout to the session's host and folder. A move or SSH destination change invalidates approval. Diagnostics are owner-only and capped at 8 KiB each for stdout and stderr. Output is not inserted into a prompt or transcript.

## Verify on Pi Roam 1.10.0

The development workspace resolves Pi Roam 1.11.0. A workspace type check does not qualify 1.10.0. For runtime tests, copy this package to an isolated directory and resolve `@earendil-works/pi-roam` from the installed 1.10.0 release's `node_modules`. Run from the copied package with Node 26:

```sh
node --import @earendil-works/pi-roam/v1/testing/register --test --test-timeout=120000 'test/*.test.ts'
```

The tests use isolated Pi instances and faux models. Run the repository check with `npm run check` from the repository root. The optional browser suite requires `CHROMIUM_BIN` and `AUTOMATION_SHOTS`.
