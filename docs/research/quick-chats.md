# Quick chats

**Status:** Research

## Goal

Provide a dedicated **Chats** section in the sidebar for lightweight, ad-hoc conversations that do not belong to a specific project or repository.

## What the plugin should offer

- **Sidebar section** — collapsible **Chats** group near the top of the sidebar (under **Automations**, above project workspaces), showing an empty state (`No chats`) when none exist.
- **One-click creation** — `+` button on the **Chats** header and a keyboard shortcut (e.g., `Ctrl+K Ctrl+N`) to start a new quick chat immediately.
- **No project required** — quick chats run without forcing the user to pick a project/repo first.
- **Standard session features** — rename, archive/done, switch model, and promote/move into a project later if a chat turns into real work.

## Implementation boundary (Pi Roam `202612251826`)

- **Register the section via `CodingRailSections` (`slot: "body"`)** — built-in sections use the same registry (`Pinned` = `10`, `Places` = `50`, `Archive` = `90`). Render the disclosure header and `+` button inside the component; use `RailRowView` for native links and row menus.
- **Do not use `CodingRailActions` for `+`** — it adds row context-menu items, not section headers.
- **Deduplication with `Places`** — the section registry adds UI only; it does not hide quick chats from `Places`. Confirm whether quick chats can live outside `Places` natively or need filtering.
- **Keyboard shortcut (`Ctrl+K Ctrl+N`)** — `CodingRailSections` does not register key chords. Check Pi Roam's global keyboard handling and conflicts before committing to that chord; have the `+` button and shortcut call the same command.

## Reference plugins (`pi-roam-directory`)

No listed plugin combines project-less chats, a dedicated **Chats** section in the native Sessions sidebar, and `Ctrl+K Ctrl+N`. Closest precedents:

- [At a glance](https://github.com/EstebanForge/pi-roam-plugins/tree/main/plugins/at-a-glance) (`estebanforge.ataglance`) — cross-project dashboard with a quick-chat composer.
- [Attention home](https://github.com/EstebanForge/pi-roam-plugins/tree/main/plugins/attention-home) (`estebanforge.attentionhome`) — home app with pending requests, recent sessions, and a quick-chat composer.
- [Captains](https://github.com/ram4-dev/rstack-pi-roam-plugins/tree/main/plugins/pi-captains) (`ram4.captains`) — gives long-lived agents a dedicated sidebar section (UI precedent).
- [Threads](https://github.com/dbachelder/pi-roam-threads) (`dbachelder.threads`) — groups sessions by state (Inbox, Working, Snoozed, Settled, Archived).

## Open questions

- Which default machine, folder (e.g., scratch/temp dir or home), and model should a quick chat start with?
- Should quick chats have any coding tools disabled by default, or use the global session defaults?
- Can quick chats be placed so they do **not** duplicate under `Places`, or does that require an upstream hook?
- Should quick chats auto-archive after inactivity, or stay until explicitly marked Done?
