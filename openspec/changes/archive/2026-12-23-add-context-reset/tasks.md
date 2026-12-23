# Tasks

## 1. Plugin action and command

- [x] 1.1 Serve a Configure-gated worker action using public Pi Roam APIs. Resolve the explicit conversation in its session’s open harness, reject non-main targets, and submit an equivalent passive reset entry with the initial default note. Test equivalence with `Conversation.reset` and that a reset cannot affect a conversation in another session, including when both sessions have the same key. Test that non-main and unknown conversations and a caller without Configure cannot write or queue a reset.
- [x] 1.2 Register the main composer-scoped **Reset context** command and its receipt-based notice. Verify its ID is `henn1001.context-reset.reset-context` and verify main targeting on an isolated host, no input dialog, and unchanged draft text. Verify the command is absent from subagent and unrelated views and cannot reset main indirectly, including on narrow layouts. Where the public feed reports the target as busy, verify the command cannot be invoked.
- [x] 1.3 Qualify placement observation through the submitted write’s own receipt and show the success notice only when placement is established. Test idle placement, a send racing the reset, and two devices submitting the same note. Verify receipt attribution, queued admission never produces a premature success notice, and unconfirmed requests are reported as such, without automatic retries.

## 2. Integration and documentation

- [x] 2.1 In an isolated host with a faux model, verify reset makes no model call when no input is queued. Test that an idle boundary with queued inputs can start their turn and places the reset before selected user inputs. On the first user message after placement, verify the configured note precedes the message, pre-reset messages are absent from active model context, and the original messages remain in the transcript and available through the enabled history tools.
- [x] 2.2 Document enablement, permissions, tested host and layouts, busy UI behavior, the queued-reset limitation, and transcript retention. Verify the host discovers `henn1001.context-reset` from `packages/context-reset/` as **Context reset**, and verify enable and disable; run `npm run check`.

## 3. Confirmation and configurable note

- [x] 3.1 Add a Pi Roam confirmation sheet before submission. Test confirm and cancel, draft preservation, main-only scope, busy behavior, and placement feedback on desktop and phone layouts.
- [x] 3.2 Add a global seeded reset-note setting with project and session overrides using Pi Roam's settings and permission conventions. Resolve the effective note on the worker, reject unavailable settings and preserve the passive write and receipt semantics. Test default, edits, inheritance, overrides, restoration, isolation and authorization.
- [x] 3.3 Update documentation and integration tests for configurable notes and confirmation. Verify first post-reset model context, retained transcript and history tools, queued-input behavior, lifecycle, all repository checks and strict OpenSpec validation.
