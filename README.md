# Pi Roam stuff

Plugins and project notes for Pi Roam.

## Plugins

- [App launcher](packages/app-launcher/README.md) — open a session's folder in an application on the Pi host.
- [Context reset](packages/context-reset/README.md) — reset the main conversation's model context without deleting its transcript.
- [Quote reply](packages/quote-reply/README.md) — append selected answer passages to a conversation draft.
- [Roam Control](packages/roam-control/README.md) — manage sessions through an owner-authenticated HTTP API and CLI.

Install this repository as one Pi plugin source:

```sh
pi-roam plugin install https://github.com/henn1001/pi-roam-stuff.git --yes
```

Pi updates the source as a unit; its plugins can be switched on or off individually.

## Notes

Each note records its status: implemented, research, or not planned.

- [Ask user](docs/ask-user.md)
- [Browser plugin](docs/browser-plugin.md)
- [Git and worktree management](docs/git-and-worktrees.md)
- [Sandboxing](docs/sandboxing-plugin.md)
- [Scheduled automation](docs/scheduled-automation.md)
- [Subagent profiles](docs/subagent-profiles.md)
