#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["typer>=0.15,<1", "rich>=13,<15"]
# ///
"""Sign in to Pi and manage sessions."""

import getpass
import ipaddress
import json
import os
import pathlib
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import uuid
from enum import Enum
from typing import Annotated

import typer
from rich.cells import cell_len
from rich.console import Console
from rich.measure import Measurement
from rich.panel import Panel
from rich.table import Table
from rich.text import Text

CONFIG = pathlib.Path(os.environ.get("XDG_CONFIG_HOME") or pathlib.Path.home() / ".config") / "pi" / "pirocli-auth.json"
API = "/x/henn1001.roam-control"
app = typer.Typer(no_args_is_help=True, pretty_exceptions_enable=False, help=__doc__)
console = Console()
errors = Console(stderr=True)


class HTTPFailure(ValueError):
    def __init__(self, status):
        super().__init__(f"Pi returned HTTP {status}")
        self.status = status


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class WhenBusy(str, Enum):
    steer = "steer"
    follow_up = "followUp"


OPENER = urllib.request.build_opener(NoRedirect())


def origin_of(link):
    url = urllib.parse.urlsplit(link)
    if url.username or url.password or not url.hostname or url.query:
        raise ValueError("Invalid sign-in link")
    if url.path not in ("/_pi-roam/sign-in/link/", "/_p4/sign-in/link/") or not url.fragment:
        raise ValueError("Expected a Pi sign-in-another-device link")
    try:
        loopback = ipaddress.ip_address(url.hostname).is_loopback
    except ValueError:
        loopback = url.hostname.lower() == "localhost"
    if url.scheme != "https" and not (url.scheme == "http" and loopback):
        raise ValueError("HTTPS required except on loopback")
    return urllib.parse.urlunsplit((url.scheme, url.netloc, "", "", "")), url.path, url.fragment


def request(url, method="GET", body=None, token=None):
    headers = {"Accept": "application/json", "User-Agent": "pirocli"}
    if token:
        headers["Authorization"] = "Bearer " + token
    data = None if body is None else json.dumps(body).encode()
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with OPENER.open(req, timeout=30) as response:
            raw = response.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:
        raise HTTPFailure(error.code) from None
    except urllib.error.URLError as error:
        raise ValueError(f"Pi connection failed: {error.reason}") from None


def save(auth):
    CONFIG.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if CONFIG.exists():
        raise ValueError("Already signed in; log out first")
    fd, filename = tempfile.mkstemp(prefix=".auth-", dir=CONFIG.parent)
    try:
        with os.fdopen(fd, "w") as f:
            json.dump(auth, f)
        os.link(filename, CONFIG)
    finally:
        os.unlink(filename)


def call(path, method="GET", body=None):
    try:
        auth = json.loads(CONFIG.read_text())
    except FileNotFoundError:
        raise ValueError("Not signed in. Run 'pirocli.py login' first.") from None
    return request(auth["origin"] + path, method, body, auth["token"])


def as_json(ctx, json_output):
    return json_output or ctx.obj["json"] or not sys.stdout.isatty()


def print_json(value):
    print(json.dumps(value, indent=2, ensure_ascii=False))


JsonOutput = Annotated[bool, typer.Option("--json", help="Print JSON instead of tables.")]


@app.callback()
def main(ctx: typer.Context, json_output: JsonOutput = False):
    """Manage sessions on a Pi using your owner sign-in."""
    ctx.ensure_object(dict)
    ctx.obj["json"] = json_output


@app.command()
def login():
    """Sign in using a one-time 'Sign in another device' link."""
    if CONFIG.exists():
        raise ValueError("Already signed in; log out first")
    origin, path, secret = origin_of(getpass.getpass("Sign-in link: ").strip())
    result = request(origin + path, "POST", {"token": secret})
    token = result.get("token") if isinstance(result, dict) else None
    if not isinstance(token, str) or not token:
        raise ValueError("Sign-in did not return a token")
    save({"origin": origin, "token": token})
    console.print("[green]Signed in.[/green] This credential grants owner access.")


@app.command()
def logout():
    """Revoke this sign-in and remove the local credential."""
    try:
        call("/_pi-roam/sign-out", "POST")
    except HTTPFailure as error:
        if error.status != 401:
            raise
    CONFIG.unlink()
    console.print("[green]Signed out.[/green]")


class FolderCell:
    """Keep the machine prefix when Rich narrows the folder column."""

    def __init__(self, path, machine):
        self.path = path
        self.prefix = f"{machine}: " if machine else ""

    def __rich_measure__(self, console, options):
        return Measurement(cell_len(self.prefix) + 1, cell_len(self.prefix + self.path))

    def __rich_console__(self, console, options):
        width = options.max_width - cell_len(self.prefix)
        path = self.path
        if cell_len(path) > width:
            used = 1
            start = len(path)
            while start and used + cell_len(path[start - 1]) <= width:
                start -= 1
                used += cell_len(path[start])
            path = "…" + path[start:]
        yield Text(self.prefix + path, no_wrap=True, overflow="ellipsis")


def list_places(ctx, kind, json_output, project=None, provider=False, model=False, thinking=False):
    query = "" if project is None else "?" + urllib.parse.urlencode({"project": project})
    rows = call(API + "/" + kind + query)
    if as_json(ctx, json_output):
        print_json(rows)
        return
    if not rows:
        console.print(f"No {kind} found.", style="dim")
        return
    table = Table(title=kind.capitalize(), header_style="bold cyan", show_lines=False)
    table.add_column("Name", style="bold", overflow="ellipsis")
    table.add_column("ID", style="dim", no_wrap=True)
    table.add_column("Workspace", min_width=len("Workspace"))
    table.add_column("Folder", min_width=len("Folder"))
    for enabled, label in ((provider, "Provider"), (model, "Model"), (thinking, "Thinking")):
        if enabled:
            table.add_column(label, overflow="ellipsis")
    for row in rows:
        folder = row["folder"]
        selection = row["model"]
        cells = [
            Text(row["name"], no_wrap=True), Text(row["workspace"]),
            Text(" / ".join(p["name"] for p in row["workspacePath"]), no_wrap=True, overflow="ellipsis"),
            FolderCell(folder["path"], folder["machine"]) if folder else Text("—"),
        ]
        for enabled, key in ((provider, "providerType"), (model, "model"), (thinking, "thinking")):
            if enabled:
                cells.append(Text((selection[key] or "—") if selection else "—", no_wrap=True))
        table.add_row(*cells)
    console.print(table)


@app.command()
def projects(ctx: typer.Context, provider: Annotated[bool, typer.Option(help="Show the provider column.")] = False, model: Annotated[bool, typer.Option(help="Show the model column.")] = False, thinking: Annotated[bool, typer.Option(help="Show the thinking column.")] = False, json_output: JsonOutput = False):
    """List projects and their IDs."""
    list_places(ctx, "projects", json_output, provider=provider, model=model, thinking=thinking)


@app.command()
def sessions(ctx: typer.Context, project: Annotated[str | None, typer.Option(help="Only sessions under this project ID.")] = None, provider: Annotated[bool, typer.Option(help="Show the provider column.")] = False, model: Annotated[bool, typer.Option(help="Show the model column.")] = False, thinking: Annotated[bool, typer.Option(help="Show the thinking column.")] = False, json_output: JsonOutput = False):
    """List sessions and their IDs."""
    list_places(ctx, "sessions", json_output, project, provider, model, thinking)


@app.command()
def create(
    ctx: typer.Context,
    name: Annotated[str, typer.Option(help="Session name.")],
    project: Annotated[str | None, typer.Option(help="Project ID; omit for a global session.")] = None,
    path: Annotated[str | None, typer.Option(help="Absolute folder path on the Pi's device.")] = None,
    json_output: JsonOutput = False,
):
    """Create a session in a project or at the Pi root."""
    body = {"name": name}
    if project is not None:
        body["project"] = project
    if path is not None:
        body["path"] = path
    result = call(API + "/sessions", "POST", body)
    if as_json(ctx, json_output):
        print_json(result)
    else:
        console.print(Text.assemble(("Created session ", "green"), result["workspace"]))


@app.command()
def send(
    ctx: typer.Context,
    session: Annotated[str, typer.Argument(help="Session ID.")],
    text: Annotated[str, typer.Argument(help="Message to send.")],
    when_busy: Annotated[WhenBusy, typer.Option(help="Steer the current run or queue a follow-up.")] = WhenBusy.follow_up,
    request_id: Annotated[str | None, typer.Option(help="Reuse this ID when retrying the same input.")] = None,
    model: Annotated[str | None, typer.Option(help="Model ID, optionally provider-qualified and suffixed with :thinking.")] = None,
    json_output: JsonOutput = False,
):
    """Send a message or steer a running session."""
    request_id = request_id or str(uuid.uuid4())
    errors.print(Text.assemble(("Request ID: ", "dim"), request_id))
    path = API + "/sessions/" + urllib.parse.quote(session, safe="") + "/send"
    body = {"text": text, "requestId": request_id, "whenBusy": when_busy.value}
    if model is not None:
        body["model"] = model
    result = call(path, "POST", body)
    if as_json(ctx, json_output):
        print_json(result)
    else:
        console.print("[green]Message sent.[/green]")


@app.command()
def stop(ctx: typer.Context, session: Annotated[str, typer.Argument(help="Session ID.")], json_output: JsonOutput = False):
    """Stop the currently running session."""
    path = API + "/sessions/" + urllib.parse.quote(session, safe="") + "/stop"
    result = call(path, "POST", {})
    if as_json(ctx, json_output):
        print_json(result)
    else:
        console.print("[green]Stopped.[/green]" if result["stopped"] else "No run is active.")


@app.command()
def answers(
    ctx: typer.Context,
    session: Annotated[str, typer.Argument(help="Session ID.")],
    entries: Annotated[int, typer.Option(min=1, max=100, help="Number of recent transcript entries to search.")] = 50,
    json_output: JsonOutput = False,
):
    """Read recent final answers and the session's current state."""
    path = API + "/sessions/" + urllib.parse.quote(session, safe="") + f"/answers?entries={entries}"
    result = call(path)
    if as_json(ctx, json_output):
        print_json(result)
        return
    console.print(Text.assemble(("State: ", "dim"), (result["state"], "cyan")))
    if not result["answers"]:
        console.print("No final answers in the selected entries.", style="dim")
    for answer in result["answers"]:
        console.print(Panel(Text(answer["text"]), title="Answer", title_align="left", border_style="cyan"))


if __name__ == "__main__":
    try:
        app()
    except (ValueError, OSError, KeyError) as error:
        errors.print(Text.assemble(("Error: ", "bold red"), str(error)))
        sys.exit(1)
