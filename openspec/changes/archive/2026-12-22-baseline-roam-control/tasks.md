# Tasks

## 1. Baseline verification

- [x] 1.1 Compare each requirement and scenario against `packages/roam-control/server.ts`, `packages/roam-control/pirocli.py` and the current README; correct discrepancies in the deltas without adding behavior.
- [x] 1.2 Run `python3 -m unittest discover -s test -v` from `packages/roam-control/` and `npm run check` as directed by the repository; record results and scenario-level coverage gaps without treating untested behavior as verified.

  Results: three CLI tests passed; plugin type-check passed after installing npm dependencies without a lockfile. Tests use an HTTP stand-in, not the plugin server. They cover successful login and logout, credential mode, piped and terminal output, forced JSON, project-filter query, explicit create body, fixed send ID and steer, idle stop response, answers and rejection of remote HTTP. They do not verify server owner/non-owner authorization, descendant filtering, actual folder placement, create timeout or duplicate creation, conversation-scoped retry, actual answer retrieval or stop behavior. CLI coverage does not exercise logout after 401, redirect rejection, generated send IDs, follow-up default, or a timed-out retry. `docs/session-cli.md` reports prior isolated-Pi checks but no verified model-generated answer. npm reported two moderate dependency vulnerabilities; no remediation was attempted.
- [x] 1.3 Run `openspec validate baseline-roam-control --strict` and resolve validation errors.

## Workflow follow-up

- After verification, obtain explicit approval before syncing specs or archiving.
- Assess whether historical documents can be removed, retaining useful user-facing information in the README; obtain approval before removal.
- Commit only after the approved follow-up is complete.
