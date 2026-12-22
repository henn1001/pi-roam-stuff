# Roam Control

Manage a Pi's sessions with an owner-authenticated HTTP API and the `pirocli.py` CLI. The plugin requires Pi Roam 1.10 and its sessions, coding and sign-in plugins. The CLI requires Python 3.11+ and `uv`; `uv` installs Typer and Rich from the script's inline dependencies.

## Install and sign in

Install the plugin source and clone the repository to run the CLI:

```sh
pi-roam plugin install https://github.com/henn1001/pi-roam-stuff.git --yes
git clone https://github.com/henn1001/pi-roam-stuff.git
cd pi-roam-stuff/packages/roam-control
./pirocli.py login       # paste a Pi "Sign in another device" link
./pirocli.py projects
./pirocli.py sessions
./pirocli.py sessions --project PROJECT_ID
./pirocli.py create --name "Global session"
./pirocli.py create --project PROJECT_ID --name "New session" --path /absolute/host/folder
./pirocli.py send SESSION_ID "Hello" --when-busy steer --model github-copilot/gpt-6-luna:low
./pirocli.py answers SESSION_ID
./pirocli.py stop SESSION_ID
./pirocli.py logout
```

The CLI keeps one sign-in at `$XDG_CONFIG_HOME/pi/pirocli-auth.json` (default `~/.config/pi/pirocli-auth.json`), mode 0600. Logout revokes the sign-in and removes the file. A device link expires after ten minutes and is single-use; a sign-in expires after 400 days of inactivity and can be revoked in Pi's settings. Link redemption uses Pi's browser flow, not a documented CLI token API.

The credential grants **owner access**. Every route verifies that the authenticated person is the Pi owner. Creation uses the owner's Make permission; send, answers and stop use server-level `SessionControl` and do not apply per-session ACLs. Messages are attributed to the owner. Protect the credential and use HTTPS outside loopback; the CLI refuses non-loopback HTTP. Relays may impose additional identity restrictions.

## CLI behavior

Session and project commands print formatted output in a terminal and JSON when piped; `--json` forces JSON in a terminal. Terminal tables separate the workspace breadcrumb from the working folder, shortening long folder paths from the left. JSON keeps the full folder path. `sessions --project` includes sessions under the project and its descendants. Creation inherits defaults from the project or Pi root. `--path` overrides the location with an absolute folder on This device, even if defaults name another machine; Pi checks the folder.

Project and session tables hide model settings by default. Use `--provider`, `--model`, or `--thinking` to show the corresponding columns; combine flags as needed. JSON always includes each project's inherited model defaults and each session's effective main-conversation model. Missing selections are null. `send --model` accepts an exact model ID, optionally prefixed by the official provider type ID as `provider/` and optionally suffixed by `:thinking` (for example `github-copilot/gpt-6-luna:low`). Provider display names and account IDs are not accepted as qualifiers. Unknown or ambiguous choices fail. Without a suffix, the current thinking level is preserved and must be supported by the selected model.

Model selection persistently configures the session before sending; it is not a per-message override. Configuration and submission are not atomic: a failed send can leave the model changed. Concurrent changes can race, and a busy run may use the new model on its next request. Request-ID deduplication applies to input, not configuration; retrying with `--model` can configure again.

Create is not idempotent: a timeout does not establish whether a session was created, so check the session list before trying again. `send` prints its request ID to stderr before sending; reuse it with `--request-id` for the same input after a timeout. Pi deduplicates within a conversation, not across conversations. A send without `--model` targets the current main conversation; a send with `--model` pins the conversation during that attempt. Either can send twice if retried after the main conversation changes. Acceptance does not mean the agent has finished. `answers` searches 1–100 recent transcript entries for final answers; it is neither a complete transcript nor a request-specific wait. `stop` affects whichever run is active when it lands.

## HTTP API

Routes are relative to `/x/henn1001.roam-control` on the Pi origin. Send the owner's Pi sign-in as `Authorization: Bearer TOKEN`; JSON bodies use `Content-Type: application/json`. The server returns 401 for a missing or invalid sign-in, 403 for a signed-in non-owner, and 400 for invalid parameters. Other failures come from Pi. No API accepts a caller-supplied author.

| Method and path | Request | Response |
| --- | --- | --- |
| `GET /projects` | — | Array of projects. |
| `GET /sessions?project=PROJECT_ID` | `project` is optional. | Array of sessions; with a project, only its descendants. |
| `POST /sessions` | `{"name":"Name", "project":"PROJECT_ID", "path":"/absolute/folder"}`; only `name` is required. | `{"workspace":"SESSION_ID"}`. |
| `POST /sessions/SESSION_ID/send` | `{"text":"Hello", "requestId":"unique-id", "whenBusy":"followUp", "model":"github-copilot/gpt-6-luna:low"}`; `whenBusy` and `model` are optional; `whenBusy` is `followUp` or `steer`. Text is limited to 100,000 UTF-16 code units. | `{"sent":true}` after acceptance. |
| `GET /sessions/SESSION_ID/answers?entries=50` | `entries` defaults to 50, range 1–100. | `state` (`idle` or `working`) and `answers` with text, time and author. |
| `POST /sessions/SESSION_ID/stop` | — | `{"stopped":true}` if a run was stopped; otherwise false. |

List rows contain `workspace`, `name`, `workspacePath` (the workspace breadcrumb), `folder`, `activity`, and `model`. `model` is null or `{provider, providerName, providerType, model, thinking}`: the provider account's stable ID and readable name, official provider type ID, model ID, and thinking level. The provider type is null if the selected account is no longer listed. The optional Provider column shows the provider type ID, or `—` when unavailable. `folder` is `{path, machine}` or `null` when no folder is set. Its path is absolute; `machine` is `null` for This device and a machine label otherwise. The sign-in flow posts the link fragment as `{"token":"..."}` to the link's `/_pi-roam/sign-in/link/` path and stores the returned token; logout posts to `/_pi-roam/sign-out`. Never send the link or token to another origin.

## Development

From this directory, run `python3 -m unittest discover -s test -v` for CLI tests against a local HTTP stand-in. With the npm development dependencies installed locally, `node --test test/api.test.ts` exercises the plugin in an isolated Pi, and `npm run check` type-checks the plugin; `pi-roam plugin check .` checks its manifest. See [validation history and limits](VALIDATION.md) for prior isolated-Pi checks and coverage gaps.
