# Quote reply

Select text in a finished agent answer and choose **Quote selection**. The plugin appends an editable Markdown quote to that conversation's draft. It preserves the draft and focuses the end; it does not send. Repeat to reply to several passages. Whole-answer Quote and Copy are separate actions.

## Enable or disable

Install this repository as a Pi plugin source using the command in the [repository README](../../README.md). Pi discovers Quote reply independently of the other plugins. In Pi's Plugins settings, turn **Quote reply** on or off; or on the Pi host use:

```sh
pi-roam plugin on henn1001.quote-reply
pi-roam plugin off henn1001.quote-reply
```

Turning it off removes the action. Existing draft text and sent messages remain ordinary text. If the transcript markers or conversation ownership do not match, the action is omitted.

## Two-draft smoke test

In a disposable session, open a main conversation and a subagent conversation with finished answers. Enter different draft text in each. Quote a passage in each pane and verify that only its own draft changes, the quote is appended, and the caret is below it. Repeat after leaving a caret and a text selection in the middle of a draft: no existing text may be replaced. A selection across answers must not offer the action.

## Native phone smoke test

On a touch-capable phone, open a disposable session in a narrow Pi Roam view. Long-press and select text in one finished answer using the native selection handles. Verify **Quote selection** is visible beside the selection and remains within the viewport. Tap it and verify the selected text is appended once to that conversation's draft, with the caret below it and the existing draft intact. Repeat after scrolling. Record the device, browser and host version with the result. Do not use a real conversation or live draft for this check.
