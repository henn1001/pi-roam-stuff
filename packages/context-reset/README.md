# Context reset

**Reset context** starts a fresh model context in the main conversation without deleting its transcript. It asks for confirmation, leaves the composer draft unchanged, and does not ask for text. Earlier messages remain available in the transcript and, when enabled and permitted, through the conversation history search and read tools.

## Enable or disable

Install this repository as a Pi plugin source using the command in the [repository README](../../README.md). In Pi's Plugins settings, turn **Context reset** on or off. On the Pi host, the equivalent commands are:

```sh
pi-roam plugin on henn1001.context-reset
pi-roam plugin off henn1001.context-reset
```

The plugin is independent of the other plugins in this repository. Disabling it removes the command; it does not undo resets or delete messages.

## Use and limits

In the main conversation, open the command menu with Ctrl+K, select **Reset context**, and confirm. Cancel leaves the conversation unchanged. A signed-in person needs Configure on the session (normally Editor). The action is not offered in subagent or unrelated views, while the main pane is hidden, when activity or target scope is unknown, or while the main conversation is known to be busy. The worker also rejects non-main, missing and unauthorized targets.

The success notice means this request's reset was placed. **Reset accepted. It may still be pending.** means placement was not confirmed. The plugin does not retry automatically. A reset that races with a run can be queued until a later boundary.

The reset is a passive write: it does not itself send a message or start a model turn. However, an idle boundary may process already queued inputs and start their turn. Durable places queued reset writes before selected user inputs at that boundary, even when an input was queued first. The model then receives those inputs in the new context. Check queued inputs before resetting if their order matters.

## Reset message

In Global Settings, open **Context reset**, select the message, edit it and choose **Save**. The initial default is:

> This conversation’s context was reset. Earlier messages remain available through the conversation history search and read tools. Consult them when needed.

Project and session Settings show the inherited **Context reset** setting. Choose **Override here** to copy and change it for that place and its descendants. The nearest setting applies; removing a local override restores inheritance. People need Editor to edit or make a setting; agents need Admin. The message can be empty or up to 100,000 characters.

The reset writes the effective message into the conversation for the model. It is not secret. If the setting is disabled or unavailable to the session, the reset is refused rather than silently using another message.

## Verification

The isolated tests passed on Pi Roam 1.11.0 with headless Chromium 161.0.8219.4 at desktop and phone viewport sizes. They cover confirmation and cancellation, command scope, Settings inheritance, busy and racing submissions, receipt attribution, queued inputs, transcript retention, and history tools. The phone test uses an emulated viewport; it is not a native-phone test. No production Pi was modified by these tests.

From the repository root, run the worker and plugin lifecycle tests, then the browser and faux-model tests:

```sh
npm test --workspace henn1001-context-reset
CHROMIUM_BIN=/path/to/chromium node --test packages/context-reset/test/browser.test.mjs
```

The browser suite is skipped if `CHROMIUM_BIN` is not set. Tests use temporary Pi servers and a faux model.

## Scheduled reset

When Session Automation is enabled, choose **Reset context** as the schedule's action and confirm unattended reset. No browser is required. The worker uses the effective message and refuses the reset if the pinned conversation is no longer main.

**Accepted** means Durable admitted the passive write, not that it placed the reset. A busy conversation can queue the write. Use **After idle** to reset once after a full quiet interval. New main-conversation input or Continue re-arms the schedule; the reset itself does not. If dispatch is interrupted and admission cannot be confirmed, Session Automation reports **Unknown** and does not retry that occurrence. Disabling Context Reset makes its scheduled action unavailable but does not withdraw writes already accepted.

With Session Automation disabled, Pi Roam can log `registry_undeclared` for the optional adapter. This does not affect interactive reset.
