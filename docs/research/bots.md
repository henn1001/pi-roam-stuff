# Bots

**Status:** Research

## What I want

A dedicated **Bots** plugin for coordinator sessions that stay alive over time without paying for stale prompt caches.

- **Dedicated session** — each bot is its own session.
- **Dedicated sidebar section** — similar to Automation, presented like a collapsible project grouping.
- **Icon and `@` mentions** — each bot has an icon and can be prompted from any other session via `@<bot-name>`.
- **DB-backed state** — memory, soul, and instructions are stored in the database, not as markdown files/pages.
- **Built-in context reset / rollover** — configurable idle reset directly inside the bot plugin (so idle bots do not pay expensive cache writes on the next message).

## Companion change: simplify Automation

Today, [Automation](../../packages/automation/README.md) supports **Compact context** and **Reset context** only because bot sessions needed an idle reset timer.

Once a dedicated Bots plugin owns idle context reset / rollover, Automation only needs two action types:

1. **Prompt** — send a prompt to the session.
2. **Bash command (+ args)** — run a command on the host where the session runs (which can invoke arbitrary operations via [Roam Control](../../packages/roam-control/README.md)).

## Reference: `howaboua-agent-stuff/plugins/bots` (`roam-dev`)

Cloned at `.ref/howaboua-agent-stuff/plugins/bots/`.

### What fits

- **Own sidebar list** — bots appear in their own section at the top of the sidebar regardless of project.
- **`@` mention in any chat** — bots can be tagged next to Pi and people, with their own icon/avatar and short description of when to tag them.
- **Idle and window-size rollover** — after a quiet period (default ~2h) or when the context window reaches a threshold (default 128k tokens), the bot resets and starts fresh.
- **Per-bot and global rules** — owners can set shared rules for all bots plus per-bot rules (what it may do alone, must ask about, or never does).
- **Per-bot capability switches** — toggle whether a bot can talk to other agents, suggest new bots, etc.
- **Own model, tools, and folder** — a bot runs with its own configuration rather than inheriting the calling chat's config.

### What to skip or change

- **Auto-prompting / "reading along"** — in the reference plugin, tagging a bot automatically makes it listen to every subsequent turn in that chat (costing a turn per message+answer, even when it stays quiet). **Skip.** Prompting via `@name` should be explicit, not an automatic subscription.
- **File/page-based memory** — stores *Me*, *People*, *Decisions*, *Curious*, and *Skills* as editable chat documents/pages. **Change.** Store memory, soul, and instructions in the database instead.
- **Autonomous background work & curiosity** — learns project usage hours, wakes up while you are away, and chases "Curious" items at night. **Skip.**
- **Tidy-up pass before reset** — by default runs an extra turn to review pages/decisions before resetting. Make rollover optional/configurable without forcing extra turns.
- **Durable multi-turn "Jobs" queue** — separate job lifecycle with Inbox questions, sleep timers, and cancel controls. Out of scope for MVP.
- **Animated pets & Imagegen** — generates animated sprites/pets and renders a draggable character over the chat. A simple icon is enough.
- **Live Voice & Feed integration** — optional companion plugin hooks; not needed.
- **Bot-to-bot loops** — multiple bots in a chat hear each other with no loop limit. Skip unless explicit bounded messaging is needed later.

## Reference: Orca Bots

From [Orca Bots quickstart](https://orca.dev/docs/bots):

- **Identity and scope** — each bot has a name, picture, purpose ("who it is and what it does"), memory, automations, and lives in a folder on one computer with a chosen agent/model/reasoning level.
- **Sidebar organization** — dedicated **Bots** section with collapsible folders, drag-and-drop sorting, pinning, and badge counts for items needing attention.
- **`@` mention does not wake the bot** — mentioning a bot in another chat tells that agent who the bot is and how to message it, without starting the bot automatically.
- **Home Chat vs. separate chats** — Home Chat is for quick asks and setup; separate chats share the bot's memory, persona, and skills while keeping context windows focused.
- **Worker delegation** — by default, code work is handed off to a worker session in its own git worktree, keeping the bot as a coordinator.
- **Triggers and connectors** — takes work from chat, schedules (hourly, daily, weekdays, weekly, cron, RRULE), tasks (GitHub, GitLab, Linear, Jira), or external connectors (Slack, etc.).
- **Group chats** — multiple bots can be grouped and explicitly mentioned in a shared room.

## Open questions

- On idle context reset, should the bot simply reset cold, or optionally write a short handover note into its DB memory first?
- When another session mentions `@bot`, does it send a message directly to the bot's session (and wait/reply), or just hand the current agent the bot's contact/info (like Orca)?
- Should a bot have one endless Home session only, or also allow spawning separate topic chats that share the same DB memory/soul/instructions?
- How should DB-backed memory, soul, and instructions be edited in the UI (settings form vs. bot tool calls)?
