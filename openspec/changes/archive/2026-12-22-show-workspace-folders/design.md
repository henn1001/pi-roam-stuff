# Design

## Context

The owner-only list handler gets breadcrumbs and activity from `RolePlaces`. The CLI renders those rows as a Rich table or passes them through as JSON.

## Goals / Non-Goals

Resolve workspace locations on the server that owns the machine settings. Do not change session creation, project filtering, or authorization.

## Decisions

- Enrich the filtered rows on the server using Pi's session location and inherited defaults. A project's immediate setting may differ from the default a new session inherits; the CLI must not reconstruct that inheritance from breadcrumbs or probe its local filesystem.
- Return `folder` as `{path, machine}` or `null`. Use a displayable machine name for remote locations and `null` for This device, relative to the Pi server. The CLI passes this data through in JSON and budgets terminal width for the folder suffix separately from the machine label.

## Risks / Trade-offs

- Resolving locations adds work per row. Resolve only the filtered rows and preserve their order.

## Migration Plan

Update the plugin and CLI together because the list field `path` becomes `workspacePath`. No stored data changes; roll both back together if needed.
