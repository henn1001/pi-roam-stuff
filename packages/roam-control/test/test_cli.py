"""CLI integration tests against a local HTTP stand-in; run with python -m unittest discover -s test."""

import http.server
import json
import os
import pathlib
import shlex
import shutil
import subprocess
import tempfile
import threading
import unittest
from urllib.parse import urlsplit

CLI = pathlib.Path(__file__).resolve().parents[1] / "pirocli.py"


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, status, value):
        data = b"" if value is None else json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self.server.requests.append((self.command, self.path, None))
        if self.headers.get("Authorization") != "Bearer test-signin":
            return self.reply(401, {})
        path = urlsplit(self.path).path
        if path in ("/x/henn1001.roam-control/projects", "/x/henn1001.roam-control/sessions"):
            return self.reply(200, [{"workspace": "01a299bd-3265-736b-b83e-1a78a53c0123" if path.endswith("sessions") else "project-123", "name": "A [bold]project" if path.endswith("projects") else "Long session name " * 20, "workspacePath": [{"name": "Root"}], "folder": {"path": "/long-prefix" * 12 + "/repo", "machine": "worker"} if path.endswith("projects") else None, "model": self.server.model}])
        if path.endswith("/answers"):
            return self.reply(200, {"state": "idle", "answers": [{"text": "Hello [red]world", "at": 0, "author": None}]})
        self.reply(404, {})

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        body = json.loads(body) if body else None
        self.server.requests.append((self.command, self.path, body))
        if self.path == "/_pi-roam/sign-in/link/":
            return self.reply(200, {"token": "test-signin"})
        if self.headers.get("Authorization") != "Bearer test-signin":
            return self.reply(401, {})
        if self.path == "/_pi-roam/sign-out":
            return self.reply(204, None)
        if self.path == "/x/henn1001.roam-control/sessions":
            return self.reply(200, {"workspace": "session-123"})
        if self.path.endswith("/send"):
            return self.reply(400 if body.get("model") == "invalid" else 200, {"sent": True})
        if self.path.endswith("/stop"):
            return self.reply(200, {"stopped": False})
        self.reply(404, {})


class CLITest(unittest.TestCase):
    def setUp(self):
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.requests = []
        self.server.model = None
        self.thread = threading.Thread(target=self.server.serve_forever)
        self.thread.start()
        self.config = tempfile.TemporaryDirectory()
        self.env = {**os.environ, "XDG_CONFIG_HOME": self.config.name}
        self.origin = f"http://127.0.0.1:{self.server.server_port}"
        self.auth = pathlib.Path(self.config.name) / "pi/pirocli-auth.json"

    def tearDown(self):
        self.server.shutdown()
        self.thread.join()
        self.server.server_close()
        self.config.cleanup()

    def run_cli(self, *args, input=None, success=True):
        result = subprocess.run([str(CLI), *args], input=input, text=True, capture_output=True, env=self.env, timeout=60)
        self.assertEqual(result.returncode == 0, success, result.stderr)
        return result

    def test_commands_and_credentials(self):
        self.run_cli("login", input=self.origin + "/_pi-roam/sign-in/link/#test-link\n")
        self.assertEqual(self.server.requests[-1][2], {"token": "test-link"})
        self.assertEqual(self.auth.stat().st_mode & 0o777, 0o600)
        self.assertEqual(json.loads(self.run_cli("projects").stdout)[0]["workspace"], "project-123")
        self.run_cli("sessions", "--project", "project-123")
        self.assertEqual(self.server.requests[-1][1], "/x/henn1001.roam-control/sessions?project=project-123")
        self.assertEqual(json.loads(self.run_cli("create", "--name", "Global").stdout), {"workspace": "session-123"})
        self.assertEqual(self.server.requests[-1][2], {"name": "Global"})
        self.run_cli("create", "--name", "Test", "--project", "project-123", "--path", "/tmp")
        self.assertEqual(self.server.requests[-1][2], {"name": "Test", "project": "project-123", "path": "/tmp"})
        sent = self.run_cli("send", "session-123", "hello", "--when-busy", "steer", "--request-id", "fixed")
        self.assertEqual(json.loads(sent.stdout), {"sent": True})
        self.assertIn("fixed", sent.stderr)
        self.assertEqual(self.server.requests[-1][2], {"text": "hello", "requestId": "fixed", "whenBusy": "steer"})
        self.assertFalse(json.loads(self.run_cli("stop", "session-123").stdout)["stopped"])
        self.assertEqual(json.loads(self.run_cli("answers", "session-123", "--entries", "10").stdout)["answers"][0]["text"], "Hello [red]world")
        self.run_cli("answers", "session-123", "--entries", "101", success=False)
        self.run_cli("logout")
        self.assertFalse(self.auth.exists())

    def test_list_models(self):
        self.run_cli("login", input=self.origin + "/_pi-roam/sign-in/link/#test-link\n")
        for model in (None, {"provider": "provider-id", "providerName": "Acme", "providerType": "acme", "model": "model-x", "thinking": "low"}, {"provider": "provider-id", "providerName": "Acme", "providerType": None, "model": "model-x", "thinking": "low"}):
            self.server.model = model
            for command in ("projects", "sessions"):
                with self.subTest(model=model, command=command):
                    self.assertEqual(json.loads(self.run_cli(command).stdout)[0]["model"], model)
                    self.assertEqual(json.loads(self.run_cli(command, "--provider", "--model", "--thinking").stdout)[0]["model"], model)
                    if shutil.which("script"):
                        for flags in ((), ("--provider",), ("--model",), ("--thinking",), ("--provider", "--model", "--thinking")):
                            cmd = "COLUMNS=200 " + shlex.join([str(CLI), command, *flags])
                            result = subprocess.run(["script", "-q", "-e", "-c", cmd, "/dev/null"], text=True, capture_output=True, env=self.env, timeout=60)
                            self.assertEqual(result.returncode, 0, result.stderr)
                            for flag, heading, value in (("--provider", "Provider", model and model["providerType"]), ("--model", "Model", model and model["model"]), ("--thinking", "Thinking", model and model["thinking"])):
                                if flag in flags:
                                    self.assertIn(heading, result.stdout)
                                    self.assertIn(value or "—", result.stdout)
                                else:
                                    self.assertNotIn(heading, result.stdout)

    def test_send_model(self):
        self.run_cli("login", input=self.origin + "/_pi-roam/sign-in/link/#test-link\n")
        for model in ("gpt-6-luna", "github-copilot/gpt-6-luna", "github-copilot/gpt-6-luna:low", "gpt-6-luna:low"):
            with self.subTest(model=model):
                result = self.run_cli("send", "session-123", "hello", "--model", model, "--request-id", "fixed")
                self.assertIn("fixed", result.stderr)
                self.assertEqual(self.server.requests[-1][2], {"text": "hello", "requestId": "fixed", "whenBusy": "followUp", "model": model})
        result = self.run_cli("send", "session-123", "hello", "--model", "invalid", success=False)
        self.assertIn("HTTP 400", result.stderr)
        request_id = self.server.requests[-1][2]["requestId"]
        self.assertIn(request_id, result.stderr)
        self.run_cli("send", "session-123", "hello")
        self.assertNotIn("model", self.server.requests[-1][2])
        self.run_cli("send", "session-123", "hello", "--thinking", "low", success=False)

    @unittest.skipUnless(shutil.which("script"), "script command required for TTY tests")
    def test_terminal_output(self):
        self.run_cli("login", input=self.origin + "/_pi-roam/sign-in/link/#test-link\n")
        def terminal(*args):
            command = "COLUMNS=120 " + shlex.join([str(CLI), *args])
            result = subprocess.run(["script", "-q", "-e", "-c", command, "/dev/null"], text=True, capture_output=True, env=self.env, timeout=60)
            self.assertEqual(result.returncode, 0, result.stderr)
            return result.stdout
        projects = terminal("projects")
        self.assertIn("A [bold]project", projects)
        self.assertIn("Workspace", projects)
        self.assertIn("Folder", projects)
        self.assertRegex(projects, r"worker: …[^│]*?/repo")
        sessions = terminal("sessions")
        self.assertIn("Workspace", sessions)
        self.assertIn("Folder", sessions)
        self.assertIn("01a299bd-3265-736b-b83e-1a78a53c0123", sessions)
        self.assertIn("—", sessions)
        self.assertEqual(sum(line.startswith("│") for line in sessions.splitlines()), 1)
        self.assertIn("…", sessions)
        self.assertIn("Hello [red]world", terminal("answers", "session-123"))
        expected = json.loads(terminal("--json", "sessions", "--project", "project-123"))
        self.assertEqual(json.loads(terminal("sessions", "--json", "--project", "project-123")), expected)
        self.assertEqual(json.loads(terminal("sessions", "--project", "project-123", "--json")), expected)
        row = json.loads(terminal("--json", "projects"))[0]
        self.assertEqual(row["workspacePath"], [{"name": "Root"}])
        self.assertEqual(row["folder"], {"path": "/long-prefix" * 12 + "/repo", "machine": "worker"})

    def test_rejects_non_loopback_http(self):
        result = self.run_cli("login", input="http://example.org/_pi-roam/sign-in/link/#test\n", success=False)
        self.assertIn("HTTPS required", result.stderr)
        self.assertFalse(self.auth.exists())


if __name__ == "__main__":
    unittest.main()
