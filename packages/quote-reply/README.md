# Quote reply

Select text in a finished agent answer and choose **Quote selection**. The plugin appends an editable Markdown quote to that conversation's draft. It preserves the draft and focuses the end; it does not send. Repeat to reply to several passages. Whole-answer Quote and Copy are separate actions.

The routing and draft-preservation gate passed on Pi Roam 1.10.0 in an isolated host, with separate main and subagent drafts. Desktop browser tests and narrow-view touch activation passed on headless Chromium 161. A manual iPhone check also confirmed native selection, nearby button placement, and append-only insertion with focus below the quote.

## Enable or disable

Install this repository as a Pi plugin source using the command in the [repository README](../../README.md). Pi discovers Quote reply independently of the other plugins. In Pi's Plugins settings, turn **Quote reply** on or off; or on the Pi host use:

```sh
pi-roam plugin on henn1001.quote-reply
pi-roam plugin off henn1001.quote-reply
```

Turning it off removes the action. Existing draft text and sent messages remain ordinary text. The plugin uses transcript DOM markers from the host; qualify a new Pi Roam version with the checks below. If markers or conversation ownership do not match, the action is omitted.

## Two-draft smoke test

In a disposable session, open a main conversation and a subagent conversation with finished answers. Enter different draft text in each. Quote a passage in each pane and verify that only its own draft changes, the quote is appended, and the caret is below it. Repeat after leaving a caret and a text selection in the middle of a draft: no existing text may be replaced. A selection across answers must not offer the action.

## Native phone smoke test

On a touch-capable phone, open a disposable session in a narrow Pi Roam view. Long-press and select text in one finished answer using the native selection handles. Verify **Quote selection** is visible beside the selection and remains within the viewport. Tap it and verify the selected text is appended once to that conversation's draft, with the caret below it and the existing draft intact. Repeat after scrolling. Record the device, browser and host version with the result. Do not use a real conversation or live draft for this check.

## Isolated browser test

The test uses a temporary Pi Roam server, a faux model and Chromium. It does not use a running Pi or its drafts. Set `PI_ROAM_TEST_PACKAGE` to the Pi Roam package directory to test a particular installed build, and `CHROMIUM_BIN` to a Chromium executable:

```sh
PI_ROAM_TEST_PACKAGE=/path/to/node_modules/@earendil-works/pi-roam \
CHROMIUM_BIN=/path/to/chromium PI_ROAM_BROWSER_TESTS=1 \
node --test packages/quote-reply/test/browser.test.mjs
```

The narrow-view automated test seeds the selection and then uses a touch event to activate the action; it does not verify native phone selection.
