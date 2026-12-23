# Design

## Context

`launch.ts` reads and validates the file for each request; `server.ts` resolves the selected ID again before launch. The commands are trusted host commands, so changing their source must not weaken owner admission or let session clients supply commands.

## Goals / Non-Goals

**Goals:** Integrate persistent owner-controlled scoped settings, retain file compatibility, and maintain per-request resolution.

**Non-Goals:** Source merging, shell execution, or changes to launch prerequisites.

## Decisions

- Use Pi Roam's supported settings mechanism and an owner-only settings surface. Keep saved lists in Pi-managed settings, not repository files or clients; enforce owner-only writes even for scoped settings.
- Resolve session, nearest project, enabled file, global setting and default in that order. Inherit the file inclusion choice from the nearest scope, defaulting to enabled. This preserves current file error behavior; silently falling back on malformed files would hide mistakes.
- Apply one validation path to both sources, including unique IDs, literal arguments and NUL checks. Validate on setting writes and again at use. Resolve on each list and launch, preserving stale-ID rejection and current command selection semantics.
- Show source status and allow saving shadowed lists. Removing a list activates the next available source. A merged list was rejected because it changes established file replacement behavior.

## Risks / Trade-offs

- [Settings can execute host commands] → Restrict writes to the Pi owner on the server, not just in the UI; retain existing launch admission and session checks.
- [A file hides setting changes] → Show the active override and document precedence.

## Migration Plan

Existing files remain active by default unless a scoped list takes priority; absent files use a saved setting or the existing default. Roll back by restoring the prior plugin; its file behavior remains unchanged, but settings-only lists will not be used by the old version.
