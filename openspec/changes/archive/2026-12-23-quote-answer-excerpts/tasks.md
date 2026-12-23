# Tasks

## 1. Prove draft routing on the installed host

- [x] 1.1 Scaffold `packages/quote-reply/` as a web-only plugin with a `ComposerParts` contribution and a minimal selection action. Verify workspace discovery and type checking against the installed Pi Roam build without modifying Pi Roam or replacing its transcript or composer.
- [x] 1.2 Before polishing the action, open distinct main and subagent drafts in Pi Roam. Quote from each pane and verify that only the source draft changes, the quote goes at the end, and the caret lands below it. Repeat with a retained caret and a retained text selection in the middle of an existing draft; neither can change where the quote goes or cause any draft text to be replaced. Verify that a cross-answer selection or mismatched conversation does not offer the action. If routing or draft preservation fails, stop and report the gap rather than routing by focus or patching the host.

## 2. Finish the selection action

- [x] 2.1 Position **Quote selection** beside the eligible range and preserve it through activation. Add browser coverage for range eligibility, stale selections, missing or mismatched DOM markers, pointer and keyboard activation, and multiline text with Markdown punctuation. Check touch selection and placement in a narrow Pi Roam view.
- [x] 2.2 Document enablement, disablement, tested host versions, and the two-draft smoke test in `packages/quote-reply/README.md`. Link the plugin from the repo README and verify that it can be enabled and disabled separately on the tested host.

## 3. Integration

- [x] 3.1 With the plugin enabled, quote two passages around a typed reply and send once. Verify the sent message preserves quote/reply order. Verify that read-only and plugin-disabled views do not offer the action, and that Copy and whole-answer Quote are unchanged where available.
