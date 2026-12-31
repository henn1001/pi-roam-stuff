# Pi Roam docs

What I want in Pi Roam, what I have now, what only partially fits, and what is missing.

Statuses:

- **Have** — shipped and working in this repo or built into Pi Roam.
- **Partial** — covers part of the goal; the gap is listed.
- **Missing** — not built yet.
- **Not planned** — decided not to build.

## Roadmap

### Have

- **Fresh context without compaction** — [Context reset](../packages/context-reset/README.md) starts a fresh model context in the main conversation and keeps the transcript.
- **Quote reply** — [Quote reply](../packages/quote-reply/README.md) quotes selected text into a reply draft.
- **App launcher** — [App launcher](../packages/app-launcher/README.md) opens a local session folder in a configured Linux host app.
- **Session API and CLI** — [Roam Control](../packages/roam-control/README.md) manages sessions through an owner-authenticated HTTP API and CLI.
- **Ask the user** — Built into Pi Roam (`pi__things__workspace__ask`). No custom plugin needed. See [Ask user decision](decisions/ask-user.md) for the input limits and historical bug workaround.

### Partial

- **Session automation** — [Automation](../packages/automation/README.md) supports cron, one-shot delay, and idle triggers in existing sessions. Actions are prompt, compact, and reset (when Context Reset is enabled). Direction: simplify to **prompt** and **bash command (+ args)** once idle reset moves into the Bots plugin (see [Bots](research/bots.md) and [Scheduled automation](research/scheduled-automation.md)).
- **Worktrees** — Git worktrees can be created manually and passed to a session or subagent, and Pi Roam can review the checkout. Missing: integrated create, list, open, and remove flows. See [Git and worktrees](research/git-and-worktrees.md). Directory leads: [Worktree option](https://github.com/KaviiSuri/pi-jama/tree/main/plugins/worktree), [Worktrees (jbcode)](https://github.com/codecorsair/pi-roam-worktrees), [Git workspaces](https://github.com/jbly-dev/pi-roam-plugins/tree/main/workspaces).
- **Multi-repo projects** — Sessions can target individual checkouts, and Changes reviews one repo at a time. Missing: project-level management and cross-repo review. See [Git and worktrees](research/git-and-worktrees.md). Directory leads: [Worktrees (mtgr)](https://github.com/Mt1Gr/agents-native-slopware/tree/main/pi-roam/plugins/worktrees), [Projects](https://github.com/thelaggingway/pi-roam-plugins/tree/main/projects).

### Missing

- **Tree navigation (`/fork`, `/branch`)** — Navigate and branch session history like Pi. Directory leads: [Tree](https://github.com/Narwhai/pi-roam-tree), [Session Fork](https://github.com/CtrlVGustavo/pi-session-fork), [会话分支](https://github.com/wangyePHD/pi-roam-plugins/tree/main/plugins/fork), [Editable Prompts](https://github.com/rajivmehtaflex/assistant-plugins/tree/main/editable-prompts).
- **`/btw` side chats** — Quick side chats that do not pollute the main conversation context. Directory leads: [Side chats (jan-bures)](https://github.com/jan-bures/pi-roam-plugins/tree/main/side-chat/plugin), [BTW](https://github.com/narumiruna/pi-roam-plugins/tree/main/packages/btw), [Side chat (ren)](https://github.com/r2dev/pi-plugins/tree/main/side), [Side Chat (quangthai)](https://github.com/QuangThai/pi-roam-side-chat).
- **Quick chats** — Dedicated collapsible **Chats** sidebar section with shortcut creation for ad-hoc chats outside any project. See [Quick chats](research/quick-chats.md).
- **Ticket management** — Integrations for Jira, GitHub, and GitLab. Directory leads: [Jira board](https://github.com/tonycsoka/pi-jira-board), [Atlassian](https://github.com/EstebanForge/pi-roam-plugins/tree/main/plugins/atlassian-me), [GitHub (luongnv89)](https://github.com/luongnv89/pi-roam-plugins/tree/main/plugins/github), [GitHub (narumiruna)](https://github.com/narumiruna/pi-roam-plugins/tree/main/packages/github), [GitLab](https://github.com/oddship/pi-roam-plugins/tree/main/plugins/oddship.gitlab).
- **Browser plugin** — Shared browser inspection and page annotations. See [Browser plugin](research/browser-plugin.md).
- **Computer use** — Control native desktop apps beyond launching them or inspecting a web page. See [Computer use](research/computer-use.md).
- **Voice** — Dictation and continuous voice calls with agents. See [Voice](research/voice.md).
- **Bots** — Dedicated coordinator sessions with DB-backed memory/soul/instructions, `@name` mentions, and built-in idle context reset. See [Bots](research/bots.md).
- **Subagent profiles** — Named, reusable delegation recipes (model, thinking, tools, context mode). See [Subagent profiles](research/subagent-profiles.md).
- **Sandboxing** — Enforced OS-level isolation for agent workloads instead of tool switches and cwd conventions. See [Sandboxing](research/sandboxing-plugin.md).

## Docs layout

- `packages/*/README.md` — operating instructions for shipped plugins.
- `docs/decisions/` — closed decisions and why we stopped or skipped work.
  - [Ask user](decisions/ask-user.md) — **Not planned.** Built-in tool covers it; documents the 400-char tool-call ID bug and workaround.
- `docs/research/` — open investigations and candidate MVPs. Not implementation commitments.
  - [Bots](research/bots.md) — dedicated bot sessions with DB-backed state and built-in idle reset; compares `howaboua-agent-stuff/plugins/bots` and Orca Bots.
  - [Browser plugin](research/browser-plugin.md) — compares `badlogic/pi-roam-browser`, `howaboua/browser`, and Orca Design Mode.
  - [Computer use](research/computer-use.md) — native app control and remote desktop viewing (`badlogic/pi-roam-computer-use`).
  - [Git and worktrees](research/git-and-worktrees.md) — worktree lifecycle and multi-repo project management.
  - [Quick chats](research/quick-chats.md) — dedicated **Chats** sidebar section for ad-hoc, project-less conversations.
  - [Sandboxing](research/sandboxing-plugin.md) — microVM isolation (`badlogic/pi-roam-gondolin`) and alternative boundaries.
  - [Scheduled automation](research/scheduled-automation.md) — simplifying Automation to prompt + bash command (+ args).
  - [Subagent profiles](research/subagent-profiles.md) — reusable delegation bundles mapped against `spawn`.
  - [Voice](research/voice.md) — compares `badlogic/pi-roam-voice` and `howaboua/live-voice`.
