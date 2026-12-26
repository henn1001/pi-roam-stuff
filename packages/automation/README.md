# Automation

Automation schedules prompts and context commands in existing Pi Roam sessions. Enable the plugin from this repository's plugin source. It targets Pi Roam 1.10.0 and uses a separate plugin ID and schedule store from the [reference automation plugin](https://github.com/badlogic/pi-roam-automation), forked at `be4e7e70fc0f2ed88dc0c446ceede2f53ea1a6bd` under the MIT license. It does not import the reference store or data from the former `henn1001.session-automation` plugin. The former data remains in place; schedules are not migrated. Disable duplicate schedules before enabling equivalent ones in this fork.

## Configure a workflow

1. Owners open **Automations** from the Coding sidebar, then select **New automation** and choose an existing session. The page lists automations across sessions with their trigger, status, and last outcome. Select a workflow's name to edit it or use its row menu to manage it.
2. Choose one action: **Send prompt**, **Compact context**, or **Reset context** when Context Reset is enabled. Choose a preset (Hourly, Daily, Weekdays, or Weekly) or configure a delay, custom interval, cron expression, or idle trigger. Hourly uses a 60-minute interval; the calendar presets use the selected local time and time zone.
3. New automations start paused. Select **Resume** to enable them. **Pause** prevents new occurrences. Editing an automation does not change the conversation or action of an occurrence in flight. Deleting it does not withdraw work already accepted.

You can also open a session's **Settings → Automations** to manage that session's workflows. Both editors require Configure on the target session, independent of write access to the inherited tool switches. Use **Settings → Agent tools → Automation tools** to control agent access. Disabling those tools does not stop existing schedules.

| Trigger | Behavior |
| --- | --- |
| Once after a delay | The save time plus the configured minutes gives one absolute deadline. |
| Repeating interval | Uses minutes from the schedule's deadline. If several slots pass during downtime, runs at most one catch-up and then schedules the next future slot. |
| Cron | Five numeric fields: minute, hour, day of month, month, day of week (0 or 7 is Sunday). Supports lists, ranges, and steps on ranges or `*`. Use an IANA zone such as `Europe/Vienna`. A missing local minute is skipped; a repeated minute uses the earlier instant only. Downtime catch-up is limited to one occurrence. |
| After idle | Waits for continuous idle across all conversations. Runs once per idle period. New main-conversation input or Continue re-arms the schedule; an After idle action cannot re-arm it. |

Active runs, queued input, and active or ready Durable-managed work, including subagents and compaction, interrupt idle regardless of origin. Sleeping timers, provider-cache maintenance, and asynchronous extension hooks outside Durable do not. Background work can interrupt the countdown without re-arming it. A restart or observation gap resets the countdown, not the re-arm requirement. Activity during a gap may go unobserved. Interrupted dispatch reports **Unknown** and is not retried.

## Delivery and outcomes

The server runs schedules without an open browser. It skips archived sessions and removes schedules for deleted sessions when it checks them. Disabling the plugin stops future dispatch; it does not retract deliveries.

Each occurrence pins the action and the session’s main conversation. If the main conversation changes before dispatch, the scheduler does not redirect the action. Prompts are attributed to the plugin and queue as follow-ups when the conversation is busy. **Compact context** accepts optional instructions. Confirm unattended reset before saving a new **Reset context** action.

The overview and session Settings show the schedule state and last dispatch outcome:

| Outcome | Meaning |
| --- | --- |
| Accepted | Durable admitted the prompt, compaction task, or reset write. The work may still be queued. This does not confirm a turn finished or context changed. |
| Skipped | The session or pinned target was unavailable for dispatch. |
| Failed | The scheduled action was refused, for example because its provider was disabled. |
| Unknown | The scheduler could not confirm admission. An interruption after recording dispatch intent can cause this even if the worker call did not start. The scheduler does not retry that occurrence. |

A one-shot schedule is done when its dispatch settles. Timed schedules can dispatch again while previously accepted work is pending. Use **After idle** to wait for tracked session work to finish and a full idle interval to pass. Recording outcomes sends no extra model input.

Only registered worker commands can run. Settings cannot invoke browser command callbacks, run shell commands, create sessions, or target another session. Disabling a provider leaves its action visible so it can be replaced or its schedule removed. It does not withdraw work already accepted. Development-only multi-action workflows are not migrated.

The optional agent tools (`henn1001__automation__tools`) still create and manage single-prompt schedules in the calling session only. They do not manage settings workflows. The owner overview controls remain available for those tool schedules.

## Verify on Pi Roam 1.10.0

The development workspace resolves Pi Roam 1.11.0. A workspace type check does not qualify 1.10.0. For runtime tests, copy this package to an isolated directory and resolve `@earendil-works/pi-roam` from the installed 1.10.0 release's `node_modules`. Run from the copied package with Node 26:

```sh
node --import @earendil-works/pi-roam/v1/testing/register --test --test-timeout=120000 'test/*.test.ts'
```

The tests use isolated Pi instances and faux models. Run the repository check with `npm run check` from the repository root. The optional browser suite requires `CHROMIUM_BIN` and `AUTOMATION_SHOTS`.
