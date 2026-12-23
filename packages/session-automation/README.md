# Session Automation

Session Automation runs ordered prompts and context commands in existing Pi Roam sessions. Enable the plugin from this repository's plugin source. It targets Pi Roam 1.10.0 and uses a separate plugin ID and schedule store from the [reference automation plugin](https://github.com/badlogic/pi-roam-automation), forked at `be4e7e70fc0f2ed88dc0c446ceede2f53ea1a6bd` under the MIT license. It does not import the reference store. Disable duplicate schedules before enabling equivalent ones in this fork.

## Configure a workflow

1. Owners open **Automations** from the Coding sidebar, then select **New automation** and choose an existing session. The page lists automations across sessions with their trigger, status, and last outcome. Select a workflow's name to edit it or use its row menu to manage it.
2. Add **Send prompt** or **Run command** actions and use the arrow buttons to set their order. Choose a preset (Hourly, Daily, Weekdays, or Weekly) or configure a delay, custom interval, cron expression, or idle trigger. Hourly uses a 60-minute interval; the calendar presets use the selected local time and time zone.
3. New automations start paused. Select **Resume** to enable them. **Pause** prevents new occurrences. Editing an automation does not change the conversation or actions of an occurrence in flight. Deleting it does not withdraw prompts already sent.

You can also open a session's **Settings → Agent tools → Automation** to manage that session's workflows. Both editors require Configure on the target session, independent of write access to the inherited tool switches.

| Trigger | Behavior |
| --- | --- |
| Once after a delay | The save time plus the configured minutes gives one absolute deadline. |
| Repeating interval | Uses minutes from the schedule's deadline. If several slots pass during downtime, runs at most one catch-up and then schedules the next future slot. |
| Cron | Five numeric fields: minute, hour, day of month, month, day of week (0 or 7 is Sunday). Supports lists, ranges, and steps on ranges or `*`. Use an IANA zone such as `Europe/Vienna`. A missing local minute is skipped; a repeated minute uses the earlier instant only. Downtime catch-up is limited to one occurrence. |
| After idle | Waits for continuous idle across all conversations. After an occurrence settles, waits another full interval from the later of settlement and the start of session idle. Does not overlap or accumulate missed occurrences. |

Active runs, queued input, and active or ready Durable-managed work, including subagents and compaction, interrupt idle regardless of origin. Sleeping timers, provider-cache maintenance, and asynchronous extension hooks outside Durable do not. If a restart or observer gap makes the start of idle uncertain, the scheduler reconciles any outstanding occurrence and waits for a new full interval. A wake is a check, not proof the interval elapsed.

## Delivery and outcomes

The server runs schedules without an open browser. It skips archived sessions and removes schedules for deleted sessions when it checks them. Disabling the plugin stops future dispatch; it does not retract deliveries.

Each occurrence pins a conversation and submits prompts as the plugin, with follow-up delivery when the target is busy. An admitted input is not a completed turn. On 1.10.0, Durable can mark a submission `done` before after-run tasks finish. The worker confirms completion only when the exact submission's answer matches a durable run-end marker for the pinned conversation. If a turn fails, stops, or cannot be confirmed, no later prompt in that occurrence is sent. Recovery never resends a step whose dispatch might already have succeeded. A missing marker is **unknown**, not success.

The overview and session Settings show workflow state and the latest outcome. Recording an outcome sends no extra model input. The optional schema-switched agent tools (`henn1001__session_automation__tools`) still create and manage single-prompt schedules in the calling session only; they do not manage settings workflows. The original owner overview controls remain available for those tool schedules.

**Run command** offers **Compact context**, with optional instructions, and **Reset context** when Context Reset is enabled. Confirm unattended reset when adding that action. The workflow waits for the exact reset or summary write to be placed before it dispatches the next action. A compaction that has nothing to summarize can advance without changing context. Use an After idle trigger if maintenance should start only when the session is quiet. Workflow order does not prevent other people, agents, or workflows from using the session.

A command with a saved receipt resumes by checking the same operation after a restart. If dispatch was interrupted before the receipt was saved, the occurrence stops as **unknown**. It does not retry the command or send later prompts. Disabling a provider leaves saved actions visible, but stops a new occurrence that reaches the unavailable action. It does not withdraw an already accepted command.

Only registered worker commands can run. The plugin does not run shell commands, invoke browser command callbacks, create sessions, or target another session. Upgrading preserves existing prompt workflows and numeric prompt receipts. In-place downgrade is unsupported.

## Verify on Pi Roam 1.10.0

The development workspace resolves Pi Roam 1.11.0. A workspace type check does not qualify 1.10.0. For runtime tests, copy this package to an isolated directory and resolve `@earendil-works/pi-roam` from the installed 1.10.0 release's `node_modules`. Run from the copied package with Node 26:

```sh
node --import @earendil-works/pi-roam/v1/testing/register --test --test-timeout=120000 'test/*.test.ts'
```

The suite uses isolated Pi instances and faux models. The crash case kills only its isolated worker. The browser screenshot suite is opt-in with `CHROMIUM_BIN` and `AUTOMATION_SHOTS`. Separate runtime probes exercised the settings entry point in Chromium and the idle observer during actual provider-cache refresh and gated async extension work. Those probes did not modify the installed runtime.

On Pi Roam 1.10.0, 32 runtime and unit tests passed. A separate Chromium run verified the Automations page, workflow creation and editing, and schedule details on desktop and phone. `npm run check` also passed. Pi Roam reports an informational manifest warning: the hyphen in `session-automation` becomes an underscore in tool names.
