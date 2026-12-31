# Automation

Automation schedules prompts in existing Pi Roam sessions. It can gate automatic runs with an optional shell command (a *precheck*) and records every attempt in a separate run history.

## Quick start

1. Enable Automation from this repository's plugin source on the latest Pi Roam release.
2. Open **Automations** from the Coding sidebar, select **New automation**, and choose an existing session. The session supplies the target machine and working folder.
3. Enter a prompt, pick a schedule trigger, and optionally add a [precheck](#optional-precheck).
4. Select **Save paused**, then **Resume** to enable the schedule.

**Pause** stops new automatic runs. **Run now** sends the prompt immediately, works while paused, bypasses any precheck, and does not move or consume the scheduled slot. Deleting a schedule stops future runs; it cannot withdraw a prompt that Pi Roam has already accepted.

You can also manage a session's workflows under **Settings → Automations**. Session **Configure** grants prompt-only management. Agent tools remain prompt-only, and disabling **Settings → Agent tools → Automation tools** does not stop existing schedules.

![Automations overview listing active, paused, and done schedules grouped by state](docs/automations.png)

![New automation split editor with weekly schedule, time zone, missed-run grace, and optional precheck](docs/editor.png)

## Schedules

The schedule picker groups triggers into **One-time**, **Recurring**, and **Session activity**. Hourly uses a 60-minute interval; Daily, Weekdays, and Weekly use local time in the selected time zone.

| Group | Trigger | Behavior |
| --- | --- | --- |
| One-time | After a delay | Save time plus the configured minutes sets one absolute deadline. |
| Recurring | Hourly, Daily, Weekdays, Weekly | Calendar presets that repeat in the selected time zone (Hourly uses 60 minutes). |
| Recurring | Fixed interval | Repeats from the schedule's deadline. If several slots pass during downtime, runs at most one catch-up and then schedules the next future slot. |
| Recurring | Cron schedule | Five numeric fields: minute, hour, day of month, month, day of week (`0` or `7` is Sunday). Supports lists, ranges, and steps on ranges or `*`, in an IANA zone such as `Europe/Vienna`. A missing local minute is skipped; a repeated minute uses the earlier instant only. |
| Session activity | When the session goes idle | Waits for continuous idle across all conversations in the session and runs once per idle period. New main-conversation input or **Continue** re-arms it; an idle-triggered action cannot re-arm it. |

Active runs, queued input, and active or ready Durable-managed work (including subagents and compaction) interrupt idle regardless of origin. Sleeping timers, provider-cache maintenance, and asynchronous extension hooks outside Durable do not. Background work can interrupt the countdown without re-arming it. A restart or observation gap resets the countdown, not the re-arm requirement, and activity during a gap may go unobserved. Interrupted dispatch reports **Unknown** and is not retried.

## Optional precheck

A precheck is a shell command that runs on the session's machine before an automatic prompt is sent. For example, in a POSIX shell, `test -f ./review-needed` sends the prompt only when the marker file exists.

- Exit `0` allows the prompt to proceed. A nonzero exit, timeout (default 60 seconds), or launch failure skips the prompt.
- **Test precheck** runs the draft command after confirmation without sending a prompt or changing the schedule.
- **Run now** bypasses the precheck.

**Shell and environment:** Pi selects the shell on the session's machine (This device or the configured SSH host). Write the command for that shell. On Windows, Pi's default shell lookup can require Git Bash; Automation does not automatically use PowerShell. If Pi cannot find a shell, the launch fails. Automation never falls back to another machine.

The command runs noninteractively in the session's working folder as the machine's configured account, without inheriting Pi's environment. It can access that account's files and network. Use read-only checks. A timeout is not a sandbox: do not detach processes or start services. If Pi loses contact after submission and cannot confirm whether the check ran, Automation records **Unknown** and sends no prompt.

**Permissions and approval:** Only a Pi owner with **Use** permission on the target machine can configure, test, or enable a precheck. Approval binds the command and timeout to the session's host and folder, so moving the session or changing its SSH destination invalidates approval. Diagnostics are owner-only, capped at 8 KiB each for stdout and stderr, and never inserted into a prompt or transcript.

## Delivery, runs, and outcomes

The server checks for due schedules at each full minute while automatic work is enabled. A slot due at `00:01:05` can first run at `00:02:00`, keeping `00:01:05` as its recorded due time. At each tick, the scheduler considers only the newest unhandled slot for each time-based schedule. Grace is measured from the original due time: with **1 minute** of grace, that slot is eligible at `00:02:00` and expires at `00:03:00`. Minimum grace is **1 minute**; default is **12 hours**. Paused recurring schedules do not accumulate missed slots. Idle triggers are checked on the minute tick and have no catch-up.

The scheduler skips archived sessions. Prompts are attributed to the plugin and queue as follow-ups when the conversation is busy. A run pins the main conversation and does not redirect if the target changes. A one-shot ends when its scheduled attempt settles; manual runs are separate. Recording an outcome sends no extra model input.

| Outcome | Meaning |
| --- | --- |
| Accepted | Pi Roam admitted the prompt. It may still be queued. |
| Skipped | A precheck did not pass, the target changed, or the scheduled slot was no longer eligible. |
| Failed | A definite refusal prevented dispatch. |
| Unknown | The scheduler cannot confirm the result of a precheck launch or prompt admission. It does not replay that attempt. |

Only one run per automation may be in precheck or dispatch at a time. A manual request during that window returns **Busy**, and a timed slot due while running settles as **Skipped · Busy**.

**Automations** and **Runs** have separate search and filters. **Runs** lists scheduled, catch-up, and manual attempts separately from the session transcript, with reasons and timing details. Automation retains up to 200 settled runs per automation for 30 days, including runs from deleted automations while their sessions exist. Cleanup runs at startup and hourly, so cached summaries can remain visible until the next pass. Diagnostics expire after 30 days regardless of cleanup.

Breadcrumbs connect the overview, automation details, and run details, with **Older** and **Newer** links between runs of the same automation. List views support arrow keys, Enter to open details, and Escape to return.

![Runs overview showing scheduled and catch-up attempts with source, timing, and outcome](docs/runs.png)

![Run detail view with outcome, scheduled and actual start times, elapsed time, conversation link, and precheck diagnostics](docs/run-detail.png)

## Provenance
- **Provenance and isolation:** Forked from the [reference automation plugin](https://github.com/badlogic/pi-roam-automation) at `be4e7e70fc0f2ed88dc0c446ceede2f53ea1a6bd` under the MIT license. Automation uses a separate plugin ID and schedule store and does not import data from the reference plugin or the former `henn1001.session-automation` plugin. Former data remains in place without migration; disable duplicate schedules before enabling equivalents here.
