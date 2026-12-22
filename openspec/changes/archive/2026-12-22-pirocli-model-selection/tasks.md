# Tasks

## 1. API

- [x] 1.1 Return inherited project and effective main-conversation model settings in list responses; verify inherited, overridden and null cases with plugin tests.
- [x] 1.2 Resolve and validate exact model selections and thinking levels against the session's available models; test all four input forms, ambiguity, invalid levels and missing current settings without mutation.
- [x] 1.3 Configure session and main conversation before sending while preserving existing no-option behavior; test successful send, configuration failure, send failure after configuration, busy behavior and retry implications.
- [x] 1.4 Document list response fields, send selection and non-atomic side effects in `packages/roam-control/README.md`; verify examples match the implemented API.

## 2. CLI

- [x] 2.1 Display provider, model and thinking for projects and sessions in terminal and JSON output; cover populated and null values in CLI tests.
- [x] 2.2 Add `send --model` forwarding without a separate `--thinking` flag; test accepted forms, server errors, no-option behavior and request IDs using the HTTP stand-in.
- [x] 2.3 Document selection syntax, preserved thinking, ambiguity and persistent effects in `packages/roam-control/README.md`; verify CLI help and examples match.

## 3. Integration

- [x] 3.1 Run `python3 -m unittest discover -s test -v` from `packages/roam-control`, `npm run check`, and `pi-roam plugin check .`; verify an isolated Pi exercise covers listing and configure-then-send when available, reporting any limits.
