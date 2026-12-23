# Tasks

## 1. Single-action dispatch

- [x] 1.1 Replace the action list and indexed occurrence journal with one action and a durable dispatch marker. Remove draft schema migration and step progression. Verify a definition with multiple actions is refused and an interrupted dispatch settles as Unknown without another worker call.
- [x] 1.2 Settle all scheduled actions at admission. Remove scheduler receipt fields, polling and reconciliation routes, the prompt run-end observer, and command effect progress. Verify a queued prompt or reset can report Accepted without waiting, a definite refusal is not Accepted, and existing trigger calculations still work.
- [x] 1.3 Keep the provider registry for discovery, bounded arguments, and server-only dispatch. Retain the shared reset operation and the interactive RPC's placement feedback. Verify an invalid target is refused, reset rejects a supplied note, and disabling Context Reset leaves Compact context available.

## 2. Settings and documentation

- [x] 2.1 Replace the action list and reorder controls with a single action picker and its fields. Keep Configure checks, unattended reset confirmation, and the ability to replace or remove unavailable actions. Verify denied settings calls and unconfirmed resets cannot enable dispatch.
- [x] 2.2 Show Accepted, Skipped, Failed, or Unknown in the schedule views. Update the Session Automation and Context Reset READMEs to distinguish admission from effect and explain After idle and interruption behavior. Verify reporting sends no extra model input.

## 3. Focused verification

- [x] 3.1 Run `npm run check` and focused headless tests for the three standalone actions, independent plugin enablement, and an interrupted dispatch at the journal boundary. Replace ordered-workflow tests with admission checks; no browser matrix or live worker crash test is required.

## 4. One dispatch per idle period

- [x] 4.1 Persist idle re-arm evidence without changing recorded table history. Require an observed new main input or Continue after dispatch, excluding After idle actions. Keep full-session quiet checks and timed triggers unchanged. Update the schedule views and help text.
- [x] 4.2 Run `npm run check` and focused headless tests for passive reset, a scheduled prompt that cannot re-arm itself, new activity and a fresh quiet interval, and restart without re-arm. Verify the store opens over its previous schema.
