# App launcher

Open a session's folder in a configured application on the **Pi host**. In the session, choose **Open in…** from Ctrl+K, then an application. From inside a Pi terminal, use Ctrl+Shift+K to open the command menu.

This first version supports Linux and the Pi owner's own launches. The session must work on This device with an existing absolute folder. The launcher uses that exact folder, including a worktree or subfolder; it does not switch to the project or repository root.

This device means the Pi server, not necessarily the device viewing the session. Remote session folders and viewer-side launches are not supported. The Pi server must have a usable desktop session and the configured program on its PATH. A successful spawn does not prove that the app displayed a window.

## Configuration

Without a configuration file, the single entry is VS Code, using `code` and the session folder. To replace the list, create `$XDG_CONFIG_HOME/pi/app-launcher.json` (or `~/.config/pi/app-launcher.json` when `XDG_CONFIG_HOME` is unset on the Pi server):

```json
[
  { "id": "vscode", "label": "VS Code", "executable": "code", "args": ["{folder}"] },
  { "id": "files", "label": "Files", "executable": "/usr/bin/nautilus", "args": ["{folder}"] }
]
```

Each `id` must be unique and contain only letters, digits, `_` or `-`. Each literal argument exactly equal to `{folder}` becomes the session folder as one argument; the process also starts in that folder. There is no shell interpolation. Changes take effect on the next picker or launch. Entries are trusted commands: only the Pi host owner should edit this file. To disable every entry, use `[]`.

The command inherits a restricted set of desktop and locale environment variables from the Pi server, not from an active terminal. Launching from an SSH/Radius session or as another person is not supported. Errors are reported rather than substituting another folder.
