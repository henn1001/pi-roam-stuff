# Proposal

## Why

Automation rejects non-Linux hosts even when Pi can run shell commands on them. Let Pi resolve the shell so Automation does not need its own platform rules.

## What Changes

- Run prechecks as command strings through Pi's execution environment on the session's local or SSH host. Remove the Linux probe and fixed `/bin/bash` path. Do not add a shell picker or a fallback to another host.
- Write commands for the target shell. If Pi cannot find a shell, skip the scheduled prompt. Preserve the timeout, exit-code handling, private diagnostics, and owner approval. Agent tools remain prompt-only.

## Capabilities

### Modified Capabilities

- `automation/workflows`: Run approved prechecks through the target host's shell instead of requiring Bash on Linux.

## Impact

Update the precheck executor, editor labels, and Automation README. Reuse Pi Roam 1.12's execution API; no new dependency or platform-specific test matrix.
