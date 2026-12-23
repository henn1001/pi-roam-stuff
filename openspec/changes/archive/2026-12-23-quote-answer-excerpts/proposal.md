# Proposal

## Why

Pi Roam's Quote action inserts the whole answer. When a long answer makes several points, a reader has to copy and format each relevant passage by hand to reply point by point.

## What Changes

- Add an optional Pi Roam plugin with a **Quote selection** action for text selected within one finished agent answer.
- Append each excerpt as an editable quote at the end of the conversation's draft, without replacing selected draft text. Leave the caret below it so the reader can reply, then repeat for other passages before sending.
- Keep whole-answer Quote, Copy, and normal sending unchanged. Do not add transcript highlights, comment threads, or separate annotation storage.

## Capabilities

### New Capabilities

- `quote-reply/excerpt-replies`: Quote selected answer text into the draft and reply to multiple excerpts in one message.

### Modified Capabilities

## Impact

Adds an independently enabled web plugin in `packages/quote-reply/`. The plugin uses the installed Pi Roam build's composer extension point and editor API. It does not patch Pi Roam or replace the transcript or composer. It uses transcript DOM markers to identify the selected answer; if it cannot identify the matching composer, it does not offer the action. The HTML widget is a review prototype, not a runtime dependency.
