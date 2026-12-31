# Voice

**Status:** Research

## Goal

Talk to Pi Roam agents by voice and dictate drafts without leaving the session.

## What the plugin should offer

- **Dictation to draft** — click-to-record, hold-to-dictate, or shortcut toggle that inserts text into the composer draft (with optional send-on-finish).
- **Continuous voice call** — toggleable live call with clear state indicator, mute, and playback stop.
- **Interruption (barge-in)** — stop playback immediately when speaking; optionally stop an active agent run on explicit stop commands.
- **Transcript integration** — spoken turns and agent replies appear in the normal conversation transcript.
- **Permissions** — gate voice by session **Send** permission and revoke/close cleanly if access changes.
- **Mobile usability** — works on iOS Safari and desktop browsers over HTTPS or localhost, with wake lock and audio unlock.

Optional later capabilities:

- **Per-bot voice & persona** — integrate with [Bots](bots.md) so each bot has its own voice and persona prompt.
- **Background / persistent call** — keep a call active across panes while remembering the originating conversation.
- **Call handoff** — transfer a call to another accessible session or subagent.

## Reference comparison

Cloned at `.ref/pi-roam-voice/` and `.ref/howaboua-agent-stuff/plugins/live-voice/`.

| Area | Badlogic — `pi-roam-voice` (`0.3.0`) | Howaboua — `live-voice` (`0.2.0`) |
|---|---|---|
| **Approach** | Local speech interface directly to the existing Roam agent (no separate voice model). | Separate cloud realtime voice assistant that can delegate to the Roam agent + standalone dictation. |
| **Transport & models** | Browser → Roam WebSocket → `pi-speech`. CPU Silero VAD + Parakeet STT; Supertonic 3 or Qwen3-TTS sentence-by-sentence. Runs on Pi host or remote self-hosted machine. | OpenAI Codex Live / GPT Live / Realtime (WebRTC browser-to-provider), xAI Grok, or Gemini Live (PCM over worker WebSocket). |
| **UX** | Composer mic toggles continuous listening; orb shows state and stops playback. Switching conversations suspends/resumes voice mode. No standalone draft dictation. | Continuous call with draggable controls across panes + separate draft dictation (click/hold/toggle, cancel, optional send-on-finish). |
| **Interruption** | Barge-in cuts playback; policy can stop active run for addressed speech or stop commands. | Playback interruption independent of mic; hanging up does not cancel work already accepted by Pi. |
| **Voices & bots** | One Pi-wide TTS model/voice (10 Supertonic presets, Qwen presets, or consent-based reference voices). | Provider voice choices, configurable voice system prompt, call transfer, and optional Bots integration for per-bot persona/voice. |
| **Dependencies & access** | Pi Roam 1.12+, no external npm runtime deps; requires downloaded models and verified `pi-speech` binary. Gated by session **Send**. | Pi Roam `^1.12.0`, Node `>=26.15.1`, `ws`/`undici`/`proxy-from-env`. Requires matching cloud provider credentials (Codex login, OpenAI/Gemini/xAI keys). |
| **Mobile** | Explicit iOS Safari audio unlock and screen wake lock. Local speech binaries for Linux/macOS/Windows (x64/arm64). | Browser mic on HTTPS/localhost; pop-out requires Chromium. No mobile parity claimed. |

## What to adopt

- From **Badlogic**: self-hosted `pi-speech` option (privacy, no extra voice API bill), direct control of the existing agent run, and iOS Safari audio unlock / wake lock.
- From **Howaboua**: standalone draft dictation (click/hold/toggle), draggable persistent call controls, and per-bot voice/persona integration.

## Open questions

- Local speech (`pi-speech`) vs. cloud realtime voice (OpenAI/Gemini/xAI) as the default?
- Is standalone draft dictation higher priority than continuous two-way calls?
- Should hanging up ever cancel an in-flight agent turn, or always let accepted work finish?
