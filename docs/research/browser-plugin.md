# Browser plugin

**Status:** Research

## Goal

Give agents tools to inspect and interact with web pages, and give people a fast way to review, annotate, and hand control back and forth on the same tab.

## What the plugin should offer

### Agent capabilities

- **Tab lifecycle** — list, open, select/show, navigate (back/forward/reload), and close tabs.
- **Read and inspect** — accessibility tree / numbered page text, text search, HTML/DOM inspection, element bounds/styles, viewport and element screenshots, console/error/network summaries.
- **Interaction** — click, hover, fill, type, key/press, scroll, wait for conditions.
- **File transfer** — upload/download bounded to the allowed working folder (or Roam things).
- **Escape hatches (gated)** — optional JavaScript evaluation and raw CDP calls behind separate switches/permissions.
- **Human handoff** — let the agent pause and ask a person to take over for login or CAPTCHA.

### Human UI

- **Shared live tab view** — render the active tab in a Pi pane with named agent cursor/activity indicator.
- **Control modes** — **Pause Pi** / **Take control** so a person can interact directly and return control explicitly (or after an idle timeout).
- **Annotations** — pin an editable comment to an element or region and send it to the conversation with screenshot, URL, coordinates, and concise DOM/style details. (Loop: **see → point → review → send → verify**.)
- **Responsive testing** — viewport presets, custom dimensions, and touch gestures.

### Security and boundaries

- **Machine & session permissions** — watching requires session/machine **Read**; taking control requires **Send** + **Use**; agent browsing requires **Work**.
- **Profile separation** — keep dedicated Agent/Private profiles separate from Personal browser profiles; sharing a personal profile must be an explicit opt-in.
- **Per-tool switches** — allow disabling individual browser tools/capabilities (e.g., `evaluate`, `raw`, `upload`/`download`).
- **Untrusted content** — treat page text and DOM content as untrusted data, not instructions.

## Reference comparison

Cloned at `.ref/pi-roam-browser/` and `.ref/howaboua-agent-stuff/plugins/browser/`.

| Area | Badlogic — `rolandkakonyi.browser` (`0.1.0`) | Howaboua — `howaboua.browser` (`0.1.1`) |
|---|---|---|
| **Focus** | Project-scoped collaborative page review with element/region annotations. | Machine-routed agent browser workflows with multiple profiles and human handoff. |
| **Runtime & scope** | Playwright-managed sandboxed Chromium on **This device** only. Conversation-scoped tabs; project-scoped cookies/storage. | CDP controlling Chrome/Chromium on any permitted machine. Shared persistent **Agent** profile, ephemeral **Private**, or opt-in **Personal**/Ardia browser. |
| **Agent tools** | Separate code-mode tools (`rolandkakonyi__browser__tools__*`): `new`, `select`, `close`, `tabs`, `navigate`, `back`, `forward`, `reload`, `read`, `screenshot`, `resize`, `click`, `fill`, `type`, `key`, `mouse`, `scroll`, `evaluate`, `diagnostics`, `inspect`, `upload`, `download`. | One multiplexed tool (`howaboua__browser__settings__browser`) with actions: `tabs`, `open`, `show`, `close`, `navigate`, `find`, `html`, `screenshot`, `network`, `click`, `type`, `fill`, `press`, `hover`, `scroll`, `wait`, `load_all`, `evaluate`, `raw`, `start`, `stop`, `upload`, `download`, `read_result`, `discard_result`. |
| **Human pane** | Concurrent interaction, **Pause Pi**, responsive presets, touch gestures, console/network summaries, **Annotate** (pins comment + JPEG + URL + coords + DOM/styles to Pi). | Follows active agent tab, named agent cursors, **Take control** (2-min idle return or hold), human handoff for login/CAPTCHA, page dialogs. No pinned annotation workflow. |
| **Permissions** | Session worker or Participant+; viewers blocked. Uploads/downloads stay in working folder. No site allowlist (localhost/LAN reachable). | Read/Send/Use/Work split; separate settings for agent browsing vs. personal profile sharing; Guardian policy hooks (not a site allowlist). |
| **Limits** | Pi Roam 1.10+ (1.x); owner installs Playwright Chromium; image-only stream up to 30 fps, no audio. | Pi Roam `^1.12.0`, Node `>=26.15.1` (README says 22.4+ on browser host); tool output capped at 36 KB / 1,000 lines with paging handles. |

Orca's [Design Mode](https://orca.dev/docs/browser/design-mode) adds one extra idea worth keeping in mind: batching multiple draft annotations before sending them to the agent.

## What to adopt

- From **Badlogic**: pinned **Annotate** review flow, project-scoped cookies/storage, responsive presets, and bounded project-folder uploads/downloads.
- From **Howaboua**: multi-machine routing, named agent cursors, explicit **Take control** / login handoff, and paged result handles for large outputs.
- From **Orca**: optional draft batching for multiple annotations before sending.

## Open questions

- Should tabs live on **This device** only (Playwright) or support remote machines via CDP from day one?
- Do we want separate tools per action (Badlogic) or one multiplexed tool (Howaboua)?
- Is a dedicated Agent profile enough, or do we need opt-in Personal browser sharing?
