# Design

## Context

Pi Roam's `ComposerParts` registry mounts plugin controls inside the stock editor. A part receives `where.session` and `where.conversation`. It can use the enclosing Elanor editor through `Composer.useActions()`, including line-boundary insertion and caret focus. The `Transcript` token has a quote callback but no built-in renderer for a replacement to wrap; the `AnswerFoot` token only exposes whole-answer Quote. Neither token needs to be replaced.

## Goals / Non-Goals

- Use the stock read, draft, permission, and send paths. Install and disable Quote Reply independently of Pi Roam updates.
- Do not patch Pi Roam, copy its transcript, use the clipboard, or simulate typing. Do not recover source Markdown, live mentions, or persistent source anchors.

## Decisions

1. **Let the source composer own the action.** Register a composer part for mounted session composers. In the installed Coding, session, and subagent views, the transcript and its composer are inside the same `[data-attach-drop]` container. Use the part's own mounted element to identify that container. Require a single non-collapsed, non-blank selection whose endpoints belong to the same `[data-transcript-markdown]` body in a `[data-transcript-answer="final"]` row. Require the nearest `[data-transcript]` conversation to match `where.conversation`, and require the source transcript and part to share the same nearest drop container. Do not route by current focus or by a global composer lookup. A read-only view has no session composer part to handle the action.
2. **Keep DOM checks in one adapter.** The drop container is documented, but the transcript and answer markers are implementation details. Do not use generated class names or inspect or modify editor DOM. If a marker is missing, the source is ambiguous, or the composer unmounts, hide the action and do not insert. Recheck the source and ownership on activation rather than routing a stale snapshot to a different pane.
3. **Show one explicit action next to the selection.** Position **Quote selection** near the visible range without changing the transcript layout. Keep a validated excerpt during the pointer press or keyboard focus transfer to the action. Clear it if the selection is replaced, the source unmounts, or the action is dismissed.
4. **Insert editable text into the same editor.** Convert the visible excerpt to a Markdown blockquote, preserving meaningful line breaks and escaping literal Markdown punctuation where needed. Use the editor's `insert` with `at: 'end'` and `startLine: true`, then focus the editor at the end after the quote and its blank line. The default insertion position uses the retained editor range and can replace draft text. Explicit end insertion preserves that text without reading or changing the retained selection; verify this in the real editor. If the editor refuses the insertion, do not report success. Use visible chip labels as text in v1.
5. **Use the widget as the interaction reference.** “Quote & reply — visual spike” shows the main conversation and a subagent with separate local drafts. It demonstrates selection, the nearby action, and typing below the quote. The sample-selection button is demo-only. The follow-up widget “Where does the quote go?” illustrates why the quote always goes at the end. Neither widget verifies native editor behavior, permissions, or routing in a real Pi Roam view.

## Risks / Trade-offs

- **Host updates can change transcript markers.** Isolate the adapter, verify it in the installed host, and repeat the two-draft smoke test when qualifying a new Pi Roam version. On mismatch, omit the action instead of guessing.
- **Selection and focus races.** Test pointer and keyboard activation, scroll repositioning, and touch selection. In particular, verify that focus transfer does not lose the excerpt or replace draft text.
- **Cross-pane routing.** Test both directions in a view with a main and a subagent draft. This is the first live implementation gate, before polishing the action.

## Migration Plan

Install the plugin separately and document the Pi Roam versions tested. Disabling it removes the selection action. Existing drafts and sent quotes remain ordinary transcript data; no migration is needed.
