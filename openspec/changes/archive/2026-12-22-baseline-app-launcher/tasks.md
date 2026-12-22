# Tasks

## 1. Baseline verification

- [x] 1.1 Compare every requirement and scenario in `specs/app-launcher/launching/spec.md` against the launcher implementation and current README; correct discrepancies in the delta without adding new behavior.
- [x] 1.2 Run the launcher tests and record any scenarios not covered by automated tests for review; do not treat untested behavior as verified by tests.

  Coverage review: the tests exercise default executable and duplicate-ID validation at the configuration function, literal folder arguments, missing executable/folder, and missing display. They do not exercise the picker selection or empty state, full default entry, configuration changes between listing and launch, duplicate-ID errors through the server, owner/session authorization, remote sessions, or the UI's error reporting. Other prerequisites and environment filtering are not exhaustively tested.
- [x] 1.3 Run `openspec validate baseline-app-launcher --strict` and resolve validation errors.
