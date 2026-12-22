# Scheduled automation

**Status:** Research

**Idea:** Let Pi Roam run automations on a schedule.

**Open question:** What’s the first task I’d want to schedule?

## Research: Orca and Pi Roam today

- [Orca scheduled automations](https://orca.dev/docs/cli/automations) documents a useful workflow: create disabled, inspect, run on demand, then enable and review history. Orca supports presets, cron and a limited RRULE subset, IANA time zones, repository/workspace and project-host targets, configurable missed-run grace, and optional terminal reuse. Scheduled shell prechecks can skip a run and record why; manual runs intentionally bypass them. Fresh runs can take allowlisted agent options. These are comparison points, not parity requirements. Orca's terminal reuse isn't the same as resuming a Pi Roam conversation.
- [Pi Roam overview](pi:pi-roam) documents workspaces, scoped plugin things, session agents, roles, and execution on a local or remote machine. These are useful existing primitives for defining where a schedule lives and where a run executes, not a scheduling feature by themselves.
- [Sessions and the transcript: Server code and a session](pi:sessions) documents the server-only `SessionControl.send` path for delivering plugin-attributed input to an existing session without a browser composer. It accepts a request ID and optional busy behavior, and refuses ended sessions. `answer` reads recent final answers, and `stop` stops a conversation. The docs point to the shipped `plugins/html-widgets/sends.ts` as precedent for dispatch, not for unattended authorization or reliable run tracking.
- [Target API](pi:target-api) documents session lifecycle and defaults. A targeted scan of the installed build (`202612200035`, `p4/plugins` and `p4/src/api`) found no obvious shipped recurring automation entry point. Treat schedule persistence, due-time wakeup, missed-run policy, and automation-specific run history as gaps for planning; session persistence or recovery alone doesn't supply them. Confirm scheduler/lifecycle hooks and a supported session-creation path before choosing architecture.

## Candidate MVP (not decided)

Try a weekday read-only project digest: summarize recent commits and local changes, without modifying files or posting elsewhere. This is a test workload, not an answer to the personal-use question above.

- One explicit project target on This device, one prompt, one fixed daily or weekday time with an explicit time zone. Start disabled. Show target, effective execution settings, and next due time before enabling. Offer Run now, pause/resume, and a short history linking to each run's transcript.
- Consider a fresh session per occurrence so each run has an isolated transcript. No overlapping runs for the same automation; record a busy skip rather than silently queueing. Start with no replay after downtime, and make that behavior visible. Defer cron/RRULE, shell prechecks, remote targeting controls, session reuse, agent argument overrides, and notifications until a workload calls for them.
- Acceptance checks: a disabled schedule never fires; an enabled one runs with the UI closed while the Pi server is up; a restart near a due time does not produce duplicate agent submissions; a busy or unauthorized target produces a visible outcome; a manual run is distinguishable from a scheduled run. Check the chosen daylight-saving policy explicitly.

## Integration to validate

A plugin-owned workspace thing could hold the definition and expose management through workspace settings. A server-side dispatcher (or a supported durable timer, if one exists for plugins) would select due definitions independently of browser connections. Persist occurrences separately, keyed by automation and scheduled instant, and reserve before dispatch. Reconcile partially launched runs on restart; a request ID is useful for correlation but does not by itself prove end-to-end deduplication or exactly-once side effects. Manual runs need their own IDs. Keep operational outcomes (skipped, dispatched, failed to launch) distinct from agent completion or a useful result.

For each occurrence, resolve the target/defaults under current permissions, then use supported session creation and plugin-attributed prompt submission. Never impersonate the creator or grant ambient owner privileges just because dispatch runs server-side. Check authorization for both manual and timed dispatch, including revoked roles, disabled tools, and deleted targets. A prompt saying “read-only” is not enforcement: choose an actual capability restriction for the digest before enabling it unattended. Verify how to correlate completion to the submitted turn rather than treating the latest transcript answer as the result.

## Open questions

- Whose durable authority pays for and permits a run: creator, workspace-owned grant, or another principal? What happens when that authority is revoked or the creator leaves?
- Can a plugin wake reliably, recover on restart/reload, and create a normally scoped project session with no user request? If not, what small platform API is missing?
- Which settings are fixed at enable time versus inherited at dispatch? How should permission changes, unavailable machines/models, DST gaps or repeated hours, and downtime appear in history?
- What should pause do to active runs? Who may inspect transcripts, and how long should run records and fresh sessions live?

## Research limits

Orca findings are from one successful cached Exa fetch of its CLI documentation, not a running Orca test. Pi findings are from the installed docs and a targeted source scan, not an exhaustive audit of internals, external plugins, or other versions. No end-to-end unattended dispatch, permission, timer, or restart behavior was tested. No design decision or implementation is implied.
