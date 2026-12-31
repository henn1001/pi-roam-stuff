# Design

## Context

`precheck.server.ts` currently probes `uname` through `/bin/bash` and repeats that check before running a precheck. Pi Roam 1.12 already accepts a command string in `MachineHost.env.exec` for local and SSH execution. Pi selects the shell and enforces the timeout.

## Goals / Non-Goals

Use the same path for **Test precheck** and scheduled prechecks. Do not add a shell picker, interpreter fallback, or per-OS commands. Shell permissions and private diagnostics stay unchanged.

## Decisions

- Resolve the existing local or SSH target without a shell probe. Pass the stored command string and exact session folder to `env.exec`; let Pi handle native path validation. Target reachability is not proof a shell is installed. Treat `shell_unavailable` as a launch failure when Pi attempts execution.
- Keep environment inheritance disabled. Do not pass a Linux-specific `PATH`; let the shell supply its defaults. Keep the existing timeout, output caps, and handling for an unknown result after submission.
- Require confirmation again for prechecks approved under the fixed Bash executor. Add an execution-mode prefix to the existing approval identity so old approvals fail the normal validation, without changing the stored schema. A reviewer approved the command under a specific execution path; do not silently reinterpret it.

## Risks / Trade-offs

Linux, macOS, and Windows depend on what Pi can execute on the target. Command syntax and available programs still vary. Pi's default Windows lookup can require Git Bash; Automation does not supply PowerShell. Describe these limits without claiming platform test coverage.

## Migration Plan

Keep existing schedule definitions. For each existing precheck, review it for the target shell and save with confirmation to restore automatic execution. Prompt-only schedules are unaffected.
