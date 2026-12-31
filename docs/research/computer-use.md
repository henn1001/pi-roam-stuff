# Computer use

**Status:** Research

## Goal

Let agents inspect and operate native desktop applications, and let people view and take over the remote desktop when needed.

## What the plugin should offer

### Agent capabilities

- **Discovery** — report permission/lock state and list running applications and windows.
- **Read UI state** — inspect a window's accessibility tree (roles, labels, values, bounds, states) and capture a screenshot of a single window (even when covered, where supported).
- **Semantic actions** — press an element or menu-bar command, open/select context menus, dismiss menus.
- **Input actions** — type or replace text in fields, send keys/shortcuts, click an element or coordinate, scroll at an element/point/center.
- **Action feedback** — optionally return the updated accessibility diff or screenshot in the same call.
- **Machine targeting** — default to the session's working machine, with optional explicit machine override.

### Human UI

- **Remote desktop tab** — live video stream of the target desktop with display selection, fit/speed controls, and named collaborator cursors.
- **Input takeover** — clicking/tapping captures input; leaving releases held keys/buttons. Physical input at the machine takes priority.
- **Mobile support** — trackpad gestures, zoom, and soft keyboard with modifiers.
- **Visible sharing state** — clear indicator and stop control when a desktop is being viewed or controlled.

### Security and boundaries

- **Permission alignment** — agent actions require machine **Work**; human open/control/close requires machine **Use**. Session readers can watch without controlling.
- **Per-tool switches** — admins can disable individual tools globally or per place.
- **Disturbance control** — distinguish background-safe actions from actions that raise windows or open native menus.
- **OS limits** — respect OS privacy prompts (Accessibility / Screen Recording) and locked-desktop / elevated-window boundaries. Never bypass lock screens or UAC.

## Reference: `badlogic/pi-roam-computer-use` (`badlogic.mac-cu` 0.5.1)

Cloned at `.ref/pi-roam-computer-use/`.

- **Architecture:** Pi server installs and starts a native driver on first use over framed stdin/stdout on the existing machine connection (no separate desktop server required).
  - **macOS:** Swift driver using Accessibility APIs + process-targeted background input (macOS 14+, tested on macOS 26.4 Apple silicon; relies on some undocumented APIs).
  - **Windows:** Rust driver using UI Automation (Windows 11 x64 via Radius or SSH; no elevated apps or UAC desktop).
  - **Linux:** No driver yet.
- **Agent tools** (`badlogic__mac_cu__tools__`): `status`, `apps`, `tree`, `screenshot`, `press`, `type`, `key`, `click`, `scroll`, `close_menu`.
- **Human UI:** **Session → + → Remote desktop** using WebCodecs (HEVC/H.264 on Mac, H.264 on Windows, capped ~3 MB/s). No audio or file transfer.
- **Gaps / risks:**
  - No Linux target driver.
  - No per-action human approval gate (`mayDisturb: true` is agent-supplied).
  - Windows has no native sharing indicator.
  - On-screen prompt-injection warnings are advisory only; agents act with the signed-in user's app authority.
  - Requires Pi Roam ≥1.11 (multiple desktop tabs require >1.12) and Node ≥26.15.1.

## Open questions

- Which target OS matters first: Linux, macOS, or Windows?
- Is window-scoped agent control enough, or is full-desktop agent capture required?
- Which actions (if any) need a human approval gate instead of agent-supplied `mayDisturb`?
