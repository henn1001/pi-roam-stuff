# App launcher

**Status:** Implemented

Implemented in [`packages/app-launcher/`](../packages/app-launcher/); see its [README](../packages/app-launcher/README.md) for current scope and configuration. The proposal and research below are historical.

**Idea:** Add a configurable launcher to Pi Roam that opens desktop apps at the current session’s working directory. Example entries: **Open in Terminal**, **Open in File Explorer**, and **Open in VS Code**. If the session is in a Git worktree, open that worktree rather than the main checkout.

## Proposed first version

- Show a person-invoked **Open in…** menu in the session UI.
- Let people define named entries with an executable and arguments, passing the resolved session path as a separate argument (or as the working directory) rather than interpolating it into a shell command.
- Start with local sessions where the desktop can access the directory. For remote sessions or sessions without a folder, explain why launch is unavailable rather than opening an unrelated folder.

## Decisions for the first version

- Offer **Open in…** through the session's Ctrl+K command menu; show a picker of configured applications. In the Pi terminal, Ctrl+Shift+K opens the command menu.
- Launch on the Pi host, not necessarily the viewing device. Support the local session folder and explain unsupported machines or missing folders.
- Keep entries owner-managed and host-local. Start with a configurable VS Code entry equivalent to `code <session-folder>`; VS Code is not a hardcoded requirement.
- The user ran `code .` successfully in the active terminal, opening VS Code in that folder. This establishes the desired workflow, not that the plugin server has the same PATH or desktop access.

## Research: current capabilities

Verified against installed Pi Roam build `202612200035`. Source paths below are relative to its `@earendil-works/p4` package.

- **Session location is a machine–folder pair.** The Terminals pane reads the session’s own `AgentKind` thing’s `location` (not an inherited agent); it distinguishes loading, no location and lookup failure. The session location picker stores the machine’s spelling of the directory after `Files.folder` resolves it. A worktree or a chosen subfolder can be that directory; use it as stored, without climbing to a Git root or falling back to the project folder, home or the server’s cwd. A subagent can work elsewhere; don’t silently substitute its location for the session’s. Sources: `pi:pi-roam`, `plugins/terminals/session-location.ts`, `plugins/terminals/locations.ts`, `plugins/sessions/location-page.tsx`.
- **Resolve by machine ID, not name or path resemblance.** The environments worker matches `location.machine` to a held machine with `work`, checks usability and selects the environment by machine kind. `ThisDevice` is the Pi server’s machine, not the browser’s. The launch endpoint should resolve the session and machine again at click time, enforce the caller’s own permissions and fail closed for missing, stale, inaccessible or unsupported locations; the worker’s agent grant is not authorization for a person to launch a GUI. Sources: `pi:pi-roam`, `plugins/environments/worker.ts`, `plugins/environments/this-device.ts`.
- **UI hooks exist.** `SessionParts` has a `header` slot rendered by the Coding session frame; `side` entries can go in the pane “+” menu but are intended for panes. `CodingRailActions` is a separate hook for rail row menus, including session rows. A project row alone does not identify which session/worktree to open. Sources: `plugins/coding/session-parts.ts`, `plugins/coding/session-header.tsx`, `plugins/coding/contract.web.ts`, `plugins/coding/registries.ts` (target API §§19–20).
- **Three machines may differ: session execution machine, Pi server, and viewer.** Spawning on the Pi host can open a desktop app only if the process can reach the intended logged-in desktop and see that folder; a service, sandbox or headless host may not. Running a terminal on SSH/Radius is not opening a GUI on the viewer. The existing desktop host bridge documents layout, route, sign-in and file drag, not arbitrary app launch; plain browser tabs have no bridge. A viewer-native helper would need a new narrow, consent-gated protocol and a reliable path mapping. An app-specific link is a separate option: [VS Code documents both a folder CLI and `vscode://file/…` URLs](https://code.visualstudio.com/docs/configure/command-line). The URL needs a registered handler and a viewer-accessible path, and browser policy may prompt or block; it does not map an SSH/Radius path to a local checkout. Remote editor integration would need explicit host identity/mapping and app-specific support. Sources: `plugins/host-bridge/README.md`, `plugins/host-bridge/spec/README.md`; VS Code docs retrieved via Exa.

## Historical implementation plan

Register a session-scoped **Open in…** command and picker for owner-invoked launches where the session is on `ThisDevice`. Target the Pi host's Linux desktop first; label the destination and never infer viewer locality from `ThisDevice`. Explain unsupported targets. The current build renders a `SessionParts` header only in a session frame embedded by another app, not the Coding app's own session screen, so a header item alone is insufficient (`plugins/coding/session-frame.tsx:8,296` in build `202612211633`).

Keep entries host-local and owner-managed. Store a label, a trusted executable and literal argv array, with a typed whole-argument session-folder token and/or a cwd option. Resolve `{machine, folder}` on the server and verify the folder still exists in the actual launch context. Pass an absolute path as one argument; avoid relying on quoting or argument splitting. Spawn directly without a shell command string or client-provided executable/argv/cwd; an executable such as `code` may itself be a script. A click sends only a session and entry ID, and the server checks both and runs with appropriate desktop user privileges. No agent-triggered launches, inherited workspace commands or attempts to run on remote machines. Treat registered entries as trusted programs: shell-free argv does not constrain executable behavior or flag interpretation. Surface failures without guessing a fallback directory. Test spaces/Unicode, worktrees, changed or deleted locations, missing binaries, headless hosts and permission failures.

**Original implementation questions:** How the server obtains the same PATH and Wayland/X11/desktop session as the terminal; whether GUI process startup can be confirmed without claiming the app actually displayed; and the command's availability across session views and terminal focus. Viewer-native support and authorization beyond the owner are deferred.
