# Subagent profiles

**Status:** Research

This is a proposal, not a design decision.

A profile would let people name and reuse a delegation recipe (for example, a reviewer with a chosen model and thinking level, narrow tools, and fresh history). It would configure a new subagent in the same session, not create a new session or a new security principal.

## What Pi Roam already supports

| Dimension | Verified in the installed build | Gap for reusable profiles |
| --- | --- | --- |
| Model and thinking | `spawn.model` takes `ModelChoice`: provider, model **and thinking**. It can be omitted to inherit; explicit models must be offered in the session. `session.configure` separately supports changing thinking on the calling conversation. Place-level Session defaults exist, but aren't named delegation recipes. | No named bundle. A thinking-only profile combined with an inherited model needs explicit resolution semantics; `spawn` has no standalone `thinking` field. |
| Tools | `spawn.tools` takes direct tool names, code mode and whole code-mode namespaces; omitted/null inherits, `[]` narrows to the mandatory subagent messaging/result surface (including `reply` when applicable). `list` exposes what the caller can grant. The main agent can update the allowlist. | No reusable or person-authored per-role selection in the documented flow. Current selectors cannot restrict individual tools inside a namespace. |
| Skills | The prompt plugin discovers skills from the working machine/folder under effective User/Project skill switches. Some are mention-only. Skills are not tool selectors; changing location can change discovery. | No `spawn` field for a skill subset or preload. Advertising, injecting, and denying access to skill source files are different requirements. |
| Context | `fresh` is the default (task as first message, no copied history); `fork` uses history up to before the current turn, not its intermediate work. Effective session prompt inputs still apply to a fresh agent. Forking with a changed model or narrowed tools can lose prompt-cache reuse. | No named context recipe, profile instruction field, or selective history transfer. Task text can already carry a deliberate handoff. |

Sources: Pi docs [`pi:pi-roam`](pi:pi-roam), `pi.subagents`, `pi.sessions`, `pi.prompt`. Source checked in installed `p4` build `202612200035`: `plugins/subagents/tool.ts` (`SpawnArgs`, `spawn`, `forkPoint`, tool selector helpers), `plugins/sessions/session-tools.ts` (`ModelChoice`/`configure`), and `plugins/prompt/README.md` (scope and discovery). The public spawn schema and docs show no profile selector; this is a finding about this build, not about all Pi extensions or future versions.

## External precedents

- [Claude Code custom subagents](https://code.claude.com/docs/en/sub-agents) bundles instructions, delegation description, model, effort and tool access. Its `skills` preload full skill text; they do **not** restrict which other available skills can be invoked. This distinction is useful for Pi's design.
- [OpenCode agents](https://opencode.ai/docs/agents/) treats a named agent as prompt, model and permissions; [model variants](https://opencode.ai/docs/models.md) can encode reasoning preferences, and [skill tools](https://opencode.ai/docs/tools) load named skills on demand. These are precedents for explicit preferences and discoverability, not permission models Pi should copy wholesale.

## Candidate MVP and integration

1. **Reuse existing spawn choices first.** Trial a named profile containing a stable key, a short delegation description, model choice (inherit or explicit provider/model/thinking), tools (inherit or allowlist), and history mode (default fresh). Keep the per-run name, task, wait/once and result schema on `spawn`. For skills, initially inherit effective discovery; a profile can recommend a skill by name, but the recommendation must not imply preloading or enforcement. If preset skills are an essential launch capability, prototype prompt integration separately before promising it.
2. **Fit place settings rather than inventing a parallel config hierarchy.** Explore a profile thing editable by authorized people and usable by session agents, with Global/project/session visibility and a defined collision rule. Start with explicit discovery (e.g. `listProfiles`) and invocation by key; no need to inject the entire catalog into every prompt or automatically route tasks. Compare this with project-file definitions before picking storage. Preserve unprofiled calls unchanged.
3. **Resolve at the existing spawn boundary.** Preview the effective selection; recheck on spawn against current Subagents Use/switch, offered model and tools, and existing location access. Reuse the `addAgent` flow that applies choices before the first request. For explicit stale references, prefer an actionable error to silently inheriting a broader tool set or choosing another model. Keep the first pass deterministic: consider refusing conflicting per-call model/tools/context fields until override semantics are agreed. Show the profile key and resolved choices on the spawn result/card; consider a launch snapshot so editing a profile doesn't mutate existing agents or restores.
4. **Test the limits before calling it policy.** Check omitted versus empty tools, namespace gating, missing model/unsupported thinking, disabled or inaccessible profiles, fresh versus fork, and restart/restore. Agents share session access and worker budget; mandatory code-mode messaging stays, and broad tools (e.g. shell) can subsume narrower ones. A reusable allowlist is not a sandbox. If adding skill preload later, resolve against the target conversation's effective skill catalog, honor mention-only policy, and test collisions, missing files, size limits and prompt precedence.

## Open questions

- Is a profile an ergonomic default or an enforceable constraint? What should happen after `update`, self-configuration, user model changes, or workspace policy changes? If enforcement is needed, a launch-time preset is insufficient.
- Who can author/use profiles, which place wins a name collision, and should profiles be portable in repo files or administration-owned settings? Could repo-authored instructions be trusted only after approval?
- Do users want skill recommendations, explicit startup injection, filtered discovery, or actual file-access isolation? Is an additive role instruction needed beyond the task, and where would it sit relative to existing instructions?
- Should thinking-only presets resolve against the current caller's choice or require a fixed model? How should unsupported levels be reported? Should fork require explicit opt-in given transcript exposure and possible token cost?

## Research limits

Reviewed docs and installed source, not a live spawn or end-to-end permission/restore test. External comparisons are based on Exa search excerpts from the linked vendor docs, not full-page fetches or runtime tests. The first search's output was clipped locally; its visible Claude fields were used only as precedent. No implementation or product decision was made.
