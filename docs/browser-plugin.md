# Browser plugin

**Status:** Research

**Idea:** Give the agent tools to inspect pages in a browser, and give me a way to review and annotate what I see.

**Open question:** How should I share an annotation with the agent and point it to the relevant part of the page?

## Research: what to borrow from Orca

[Orca's browser overview](https://orca.dev/docs/browser/overview) describes real Chromium tabs scoped to a worktree, with the person and agent operating on the same tab/session. It distinguishes where the page renders from where its network traffic originates. [Design Mode](https://orca.dev/docs/browser/design-mode) is the closer precedent for this idea: pick an element or draw on a screenshot, review drafts, then send to the agent. Orca can capture HTML, computed styles, a crop and optional source location, but defaults to short summaries when sending notes. The useful loop is **see → point → review → send → verify**, not full browser parity.

## Verified in this Pi Roam installation

| Existing surface | Reuse and gap |
| --- | --- |
| `pi:pi-roam`: sessions, scoped things, roles, agent tools and mentions | A natural home for permissions and context delivery; not a browser runtime. `pi.chrome` is the Pi UI shell, not Chromium. No dedicated browser surface appeared in the loaded plugin inventory. |
| `pi.canvas` (`plugins/canvas/README.md`, `plugins/canvas/sends.ts` in the installed p4 source) | Existing visual region + note delivery, attributed to the person and gated by Send on the owning session's agent. Good precedent for transcript and permission behavior; no live web page or DOM anchor. |
| `pi.html-widgets` (`plugins/html-widgets/README.md`) | Versioned generated HTML, a sandboxed frame and a structured send bridge. Can demonstrate a review UI but cannot inspect arbitrary third-party page DOM across origins; some sites also disallow framing. |
| `pi.ports` (`plugins/ports/README.md`) | Existing private/public forwarding for a program on a machine. Can help a person reach a dev app; doesn't supply tab state, shared control or DOM inspection, and access from a future browser runtime needs separate verification. |

## Candidate MVP (not a decision)

Start with a session-scoped review surface for a single approved dev app and one isolated tab. Let the person navigate/reload and see the rendered page; let the agent inspect that same tab with bounded screenshot and DOM/accessibility summaries. Start with read-only agent inspection, not click/fill, arbitrary JS, credential import, public browsing, DevTools or remote workspace parity.

For the first annotation, choose a screenshot region or element, write a note and preview exactly what will be sent. Offer a screenshot crop, page URL with sensitive parts removed, viewport and capture revision/time; for a pick, include a concise role/name and a best-effort locator, rather than full DOM/CSS by default. The capture is the durable evidence; the locator is only a hint for reinspection. After reload or UI change, label a stale/ambiguous anchor instead of silently selecting a different element. Success: the agent can identify the intended UI from the transcript even after the page changes, then inspect the current page for verification.

## Integration options to validate

- **Low-cost workflow test:** use an existing dev preview and a screenshot on Canvas, with region + note sent to the session. This tests handoff usefulness, not live DOM or same-tab behavior.
- **Managed browser candidate:** run an isolated Chromium context on a chosen execution host; show its rendered output in a Pi pane and use one tab ID for both the view and read-only tools. Validate input latency, accessibility, frame capture, resource/teardown behavior and network reachability before choosing it. A local browser extension/companion could preserve native interaction instead, but adds distribution, permissions and pairing friction. A plain iframe isn't a general substitute for either.
- **Pi integration:** follow `pi:writing-plugins` for the server/web split; consider a session-owned browser thing only if sharing or durable references warrant one. Keep annotation delivery on existing transcript/send conventions; enforce permissions on the server for viewing, inspection and sending, including after revocation. Never expose a browser control endpoint to viewers. Use fresh profiles, deny access outside the approved dev origin (including redirects/subrequests as appropriate), omit credentials and sensitive captures by default, and treat page content sent to the agent as untrusted data, not instructions.

## Open questions

- Which first workflow needs live DOM rather than screenshot comments? Should annotations be transcript attachments only, or also drafts that survive reload?
- What should the agent get by default: crop and note only, or also role/name and locator? What must be explicitly opted into, redacted, or expired?
- Where should the browser run relative to the app and Pi server, and what does `localhost` mean there? Can private forwarding work without exposing the app or sharing the person's auth?
- Should tab state follow the session or project/worktree? In a shared session, who controls navigation, and can someone see the page without seeing stored captures (or vice versa)?
- What is the minimum usable pane experience on desktop and phone? Are streaming latency and process costs acceptable on the target hardware?

**Research limits:** Orca pages were retrieved successfully from Exa's cache; their documented behavior was not tested hands-on. Pi findings are from `pi:pi-roam`, the active plugin inventory and installed plugin docs/source layout, not an exhaustive audit of third-party plugins or runtime experiments. No implementation or architecture decision was made.
