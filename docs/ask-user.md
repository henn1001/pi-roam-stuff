# Ask user: choices with a written answer

**Status:** Not planned

A separate plugin will not be implemented: Pi Roam provides the required tool. The research and workaround below are retained for context.

**Decision:** Use Pi Roam's built-in `pi__things__workspace__ask`; the local alias plugin is unnecessary and has been removed. The tool returns a receipt immediately and delivers the answer as a new input to the asking conversation, including a subagent. It offers either 2–10 choices or, when `choices` is omitted, a freeform answer—not both in one question.

## Core bug and temporary workaround

**Affected build:** Pi Roam 1.10.0, installed build `202612211633`. A short question with short choices failed from Code Mode with `args/origin/toolCall: expected at most 400 characters`. This is a limit on the internal tool-call ID, not on the question text. The recorded ID for a later test was 461 characters.

The request adapter passes the harness call ID as `origin.toolCall`. Code Mode appends a nested-call suffix to the provider's ID; provider IDs can already exceed 400 characters. The request contract limits that field to 400, and the transcript renderer independently imposes the same limit. With the old renderer, a long ID can leave an inline card at the generic “Agent sent a request” placeholder.

**Temporary local patch:** increased both limits to 16,384 in the installed server and worker bundles, the installed request contract, and the transcript renderer source. After a server restart and browser refresh, a test question appeared inline and its answer reached the calling subagent; an earlier test was answered from the Inbox. This does not verify every lifecycle or permission case. The patch is outside this repository and can be overwritten by an update or reinstall.

**Durable core fix needed:** make the request creation, delivery and transcript-rendering contracts accept valid harness call IDs consistently. Preserve complete identity and uniqueness; do not silently truncate IDs. Add regression coverage for IDs over 400 characters, including Code Mode, inline rendering and answer delivery to the originating subagent. The temporary 16,384 limit is a workaround, not a proven universal bound. Report the bug upstream; no upstream fix has been submitted here.

**Code references:** `src/api/v1/worker/request-raise.ts`, `dist/src/things/request-contract.js`, and `plugins/transcript/request-entries.tsx` in the installed `@earendil-works/pi-roam` package. Code Mode's nested ID construction is in `@earendil-works/pi-durable/dist/harness/tool.js`.

## Earlier research and proposals

The material below predates the native-tool discovery and is retained for context, not as the current implementation plan.

## Harness precedents

- [OpenCode `question`](https://opencode.ai/docs/tools#question) pauses execution for an interactive form with a header, prompt and choices. Freeform is always available, `multiple` opts into multiple selections, and dismissing cancels. The client must support the form.
- [Claude Code Agent SDK: Handle approvals and user input](https://code.claude.com/docs/en/agent-sdk/user-input) distinguishes clarification (`AskUserQuestion`) from approval. The integrating app surfaces the question and returns the answer through the SDK. This is a precedent for answering the pending interaction rather than asking the model to infer a selection from unrelated chat; it does not establish that Roam supports the same mechanism.
- Roam's existing composer already supports the plain-text fallback. Structured choices buy faster responses, explicit attribution to a question, and validation; they need not imply a blocking tool call.

## Verified in Roam

- `pi:pi-roam` describes sessions as places with a main agent and separate subagent conversations. Roles at places or things confer kind-specific ticks; visibility isn't automatically permission to send. A plugin can supply its own thing, tools and view.
- `pi.html-widgets` and installed `plugins/html-widgets/README.md` document sandboxed forms, persistent shared JSON state, a side-pane view and `pi.send`. The widget sends an attributed input to the **main** agent in its owning session. Widget state is shared and last writer wins on the same key; it shouldn't arbitrate who answered first. A widget prototype can exercise the UI but stock `pi.send` does not route to arbitrary asking subagents.
- `plugins/html-widgets/sends.ts` shows a server-mediated path: derive the person from the signed-in principal, verify the widget lives in the session, check and watch the session agent's Send access through placement, then call server-only `SessionControl.send` with a custom transcript entry, a scoped request ID and `whenBusy: "followUp"`.
- `plugins/sessions/contract.ts` (`ServerInput`, `SessionControl`) accepts an explicit conversation key, defaults to main when omitted, deduplicates by author/request ID/conversation and queues follow-up input when busy. It submits input through the harness; it does not return a value to a suspended tool call. Ended session work rejects the call.

## Superseded implementation target

Expose `ask_user({ question, choices })` in main and subagent conversations. Show a reusable side-pane form with one choice or **Other…**. Return `{ questionId, status: "answered", answer, respondent }` to the original tool call; `answer` is either `{ kind: "choice", id }` or `{ kind: "text", text }`. Cancellation and expiry return distinct statuses, not fabricated answers. Proposed bounds: 1–8 choices, unique stable IDs, 120 characters per label, 2,000 for prompt and written answer, 15-minute expiry. Defer multi-select, bundles and polls. Show validation, submitting, accepted and closed states; don't mark accepted until the server confirms. A prose fallback must not ask someone to answer in main chat for a subagent.

### 1. Prove the waiting path first

Use a conversation-aware tool, following `plugins/subagents/tool.ts`, not just a session-wide kind tool: its tool callback receives the trusted `api.conversationId`, and its `waitFor` awaits `api.waitForTask(id, context)` before returning the result. `plugins/subagents/worker.ts` and `tasks.ts` are precedents for worker-owned tasks, not evidence that an external human response can complete a new task across restart. Prototype a bounded wait with a signed-in test submission and prove it returns to a running subagent without inserting anything into main. Verify tool/codemode time budgets, abort propagation and whether package exports let a separately installed plugin register the same class of tool and task. If that API is unavailable, identify the minimal host extension before building the form; don't assume built-in imports are public.

If an in-call wait is infeasible, the alternative changes the tool contract: return `pending`, end the turn, and later deliver a person-attributed follow-up explicitly to the original conversation. `plugins/sessions/session-control.ts` forwards the supplied key to `OpenHarness.submit`. Test idle and busy subagents plus archived/deleted and one-shot agents before adopting this alternative. It must not silently substitute for the blocking contract or omit the key.

### 2. Keep the form separate from answer delivery

A manual demo verified widget → transcript → main-agent response. To reuse it, ship a fixed form template and instantiate one per question; never generate HTML with the model. Render prompt/labels as text and keep IDs opaque. `plugins/html-widgets/worker.ts` shows creation via `makeAsAgents`; showing is a separate workspace `open` operation. `frame.ts` and `widget-frame.tsx` show the sandbox-to-parent bridge. The frame has no authenticated Pi access: **stock `pi.send` cannot complete this tool**, and writable shared `pi.state` is not proof of who answered.

Recommended standalone path: a session-local question thing with an authenticated native form, using widget styling/interaction as the prototype. Follow `plugins/markdown-documents/contract.ts`, `server.ts` and `web.tsx` for a thing with server methods and a view. If retaining the actual widget frame is important, first scope a widget-plugin extension: bind an immutable question target to that instance on the server and add a narrow bridge operation for submission through the authenticated parent. Do not allow arbitrary RPC names or trust a destination supplied by frame JS. Reuse `widget-frame.tsx` frame/source checks and `sends.ts` principal/access pattern; leave ordinary sends unchanged. Choose this route only if the widget dependency and extension are acceptable; neither path needs a main-agent relay.

### 3. Server state and permissions

Persist question ID, owning session, trusted origin conversation and waiting call/task correlation, prompt and choices, expiry, state, and accepted response with respondent and timestamp. Have the server register the wait before revealing the form; read the persisted state before subscribing so a fast submission isn't lost. Use an atomic transition from pending to answered/cancelled/expired. A retry of the same submission is idempotent; concurrent eligible respondents get one winner. Keep form edits local before submission. If the server accepts but the wait fails, show delivery failure separately and don't forward to main.

Treat visibility and submission separately. Candidate MVP policy: visible to people with read access to the question in the session; first signed-in person with read access and current Send access wins. Check permissions at submit time, derive respondent identity from the signed-in principal, and bind the lookup to the owning session. Borrow `SessionAccess` and the revocation handling in `plugins/html-widgets/sends.ts`; verify how private subagent visibility applies before exposing its questions. If the target cannot be exposed under equivalent access, refuse to open the question. Written answers are user data, not privileged instructions or approval for another action. Targeted/private answers and polling are out of scope.

### 4. Lifecycle and acceptance tests

- Browser reload or two tabs: reconstruct the same pending question from server state; submit once; both views reflect the outcome. Reopening a closed question doesn't run the tool again.
- Main and subagent: submit both a choice and **Other…**; verify the result is attached to the initiating call, and no chat input or new run is sent to main for the subagent case. Verify hostile strings render as text.
- Shared sessions: deny a read-only viewer without Send, revoked access, another session's caller and tampered IDs. Race two eligible submissions, retry after a dropped response, and verify one accepted answer and one result.
- Stop, timeout, agent archival and session end: clear the wait and make the pane non-actionable. Race Stop against submission and verify neither double completion nor retargeting. Closing only the pane doesn't cancel the server-side question.
- Server or plugin restart: prove the task and question recover together before claiming restart support. Otherwise reconcile stranded questions to a visible interrupted state and require a new ask; never leave an answerable form with no recipient. Test the restart window between acceptance and completion explicitly.

**Build order:** routing/wait proof → question state and permission tests → native view or narrow widget bridge → reload and interruption tests. Inline cards, mobile polish beyond a usable pane, and multi-select can follow. The blockers before choosing an integration are the externally available conversation-aware tool/task APIs and the wait's actual lifecycle under the installed harness.

## Research limits

The earlier proposal reviewed `pi:pi-roam`, widget documentation and selected installed sources (widgets, sessions, subagents and thing-view precedents) in the installed `@earendil-works/p4` package (build `202612200035`). External comparison used the `web` skill (Exa search and successful cached fetches of the two linked docs); not a survey of all harnesses or versions. That review included a manual main-agent widget demo, but no live restart, permission or subagent delivery tests. The later native-tool test is described above. Neither review is an exhaustive API audit.
