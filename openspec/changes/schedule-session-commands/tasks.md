# Tasks

## 1. Command contract and ordered runner

- [x] 1.1 Define the versioned worker registry and server-only dispatch and reconciliation routes. Use a fixture provider to verify cross-plugin discovery, stable identity, argument validation, and refusal of direct person or agent calls.
- [x] 1.2 Add command actions and tagged receipts to the workflow schema and occurrence journal. Extend the runner to wait for the exact effect, advance on a confirmed no-op, and stop on unavailable, skipped, failed, or unknown outcomes. Test pending commands between other steps, interrupted dispatch, restart with a saved receipt, target pinning, and existing prompt-only definitions and receipts.

## 2. Context commands

- [x] 2.1 Register Compact context using the worker compaction API. Test instruction forwarding, a real compaction, a queued summary that blocks the next action, an empty result, and failed or aborted tasks.
- [x] 2.2 Share Context Reset's write operation between the existing person-only RPC and its optional scheduler adapter. Test main-target and note validation, receipt-based placement, unchanged interactive confirmation and authorization, and passive reset without transcript deletion. Document the optional integration in `packages/context-reset/README.md`.

## 3. Workflow settings and reporting

- [x] 3.1 Add Run command to the editor with adapter choices, arguments, action ordering, and explicit confirmation before enabling a new reset action. Test unauthorized and invalid saves, reordering, and editing a workflow whose provider is disabled.
- [x] 3.2 Show command progress and stop outcomes in the existing workflow views. Verify that pending is not presented as success and that outcomes do not send model input. Document command ordering, provider availability, and restart behavior in `packages/session-automation/README.md`.

## 4. Integration verification

- [x] 4.1 On an isolated Pi with the browser closed, run `Reset context → Send prompt → Compact context → Send prompt`; verify each prompt sees its preceding command's effect. Simulate restart at the runner journal boundary: resume the recorded command without duplicate dispatch, and stop if dispatch has no receipt.
- [x] 4.2 Verify each plugin works independently and that disabling Context Reset makes only its command unavailable. Run `npm run check`, focused Session Automation tests, and the isolated Context Reset worker suite. Record Pi Roam versions; the browser matrix and live crash test are outside this reduced verification pass.

Verification: Pi Roam 1.10.0 passed the focused Session Automation tests for registry admission, saved-receipt recovery, Configure access, prompt order, and empty and real compaction. Pi Roam 1.11.0 passed the Context Reset worker suite, including provider disablement and the mixed workflow's model requests. `npm run check` passed. No browser matrix or live crash test was run.
