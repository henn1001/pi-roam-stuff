# Tasks

## 1. Prompt-only schedules and storage

- [x] 1.1 Remove scheduled command adapters from Automation and Context Reset. Check prompt-only validation and preserve the interactive Reset tests. Document the pre-upgrade deletion step in the Automation README.
- [x] 1.2 Add versioned occurrence migration and a run ledger without changing the original table fingerprint. Verify reload against the populated live store; existing schedules must remain readable without a reset.

## 2. Prechecks and run settlement

- [x] 2.1 Bind approval to the Linux execution target and command, cap diagnostics, and enforce the timeout. Verify local execution and loopback SSH worker execution, including cleanup within the process group. Document the host and cleanup limits alongside the precheck instructions.
- [x] 2.2 Add durable launch and dispatch intent, missed-run grace, and manual bypass. Use the Automation e2e suite to verify catch-up and that a failing precheck does not send the scheduled prompt or expose its diagnostics in the overview.

## 3. Owner interface

- [x] 3.1 Add the Coding overview, run details, and shared editor. Verify desktop and narrow layouts, the New automation position across tabs, and filter dismissal in Chromium.
- [x] 3.2 Use in-app confirmations for draft discard, test, and precheck approval. Verify in Chromium that declining discard preserves the draft and declining a test leaves no result, then confirm a test and verify its output appears in the editor.

## 4. Integration

- [x] 4.1 Run the Automation package checks and isolated runtime verification on the supported Pi Roam release. Check the live reload and Chromium flows on Pi Roam 1.12.0.

## Workflow follow-up

- Before archive, reconcile the existing uncommitted edits in `openspec/specs/automation/workflows/spec.md` with this delta. The delta is relative to the committed requirements; the working-tree spec already contains some of its additions and removals. Keep the updated Purpose text.
