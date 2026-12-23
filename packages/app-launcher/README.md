# App launcher

Open a session's folder in a configured application on the **Pi host**. In the session, choose **Open in…** from Ctrl+K, then an application. From inside a Pi terminal, use Ctrl+Shift+K to open the command menu.

This first version supports Linux and the Pi owner's own launches. The session must work on This device with an existing absolute folder. The launcher uses that exact folder, including a worktree or subfolder; it does not switch to the project or repository root.

This device means the Pi server, not necessarily the device viewing the session. Remote session folders and viewer-side launches are not supported. The Pi server must have a usable desktop session and the configured program on its PATH. A successful spawn does not prove that the app displayed a window.

## Configuration

As the Pi owner, open **Global Settings → App launcher**. To configure one project or session, open its Settings, find the inherited **App launcher** row, and choose **Override here**. Use **Edit as JSON** to save or remove the list for that scope. These settings persist on the Pi, not in the repository.

The launcher takes the entire list from the first available source in this fixed order:

1. The session's saved list.
2. The nearest project with a saved list.
3. The host file `$XDG_CONFIG_HOME/pi/app-launcher.json`, or `~/.config/pi/app-launcher.json` when `XDG_CONFIG_HOME` is unset on the Pi server.
4. The Global saved list.
5. The built-in VS Code entry, which runs `code` with the session folder.

**Use the global file** controls only the host file. It starts on in Global, and projects and sessions inherit the nearest choice until they set their own. **Use inherited value** clears a local choice. If the file is enabled and no scoped list takes precedence, an invalid or unreadable file blocks listing and launching instead of falling back.

Settings show which sources are found and which one is active at that scope. Save `[]` to offer no launchers at that priority, or remove the saved list to use the next source. The launcher checks the sources again for each picker and launch.

The editor and host file accept the same JSON:

```json
[
  { "id": "vscode", "label": "VS Code", "executable": "code", "args": ["{folder}"] },
  { "id": "files", "label": "Files", "executable": "/usr/bin/nautilus", "args": ["{folder}"] }
]
```

Each `id` must be unique and contain only letters, digits, `_` or `-`. Each literal argument exactly equal to `{folder}` becomes the session folder as one argument; the process also starts in that folder. There is no shell interpolation.

Entries are trusted commands that run as the Pi server user. Only the Pi owner can save launcher settings, and only the host owner should be able to edit the host file. The session picker sends an application ID, not a command.

The command inherits a restricted set of desktop and locale environment variables from the Pi server, not from an active terminal. Launching from an SSH/Radius session or as another person is not supported. Errors are reported rather than substituting another folder.

## Rollback

Versions without scoped settings ignore project and session lists and the file toggle. They use the host file whenever it exists. Versions without any settings also ignore the Global saved list. To keep a settings-only list on a version that does not read it, copy its JSON to the host file first; that file applies to the whole Pi.
