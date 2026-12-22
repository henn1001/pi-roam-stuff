# Roam Control validation

## Historical isolated-Pi checks

On Pi Roam 1.10.0, isolated-Pi tests exercised owner and non-owner access, device-link login, global and project creation, inherited and explicit paths, project filtering, send, answers, stop and logout. CLI tests covered JSON and terminal output, credential permissions and HTTPS policy. An actual model-generated answer was not verified in those tests. These results describe that test run, not current coverage.

## Limits

There is no prompt-specific wait or streaming API. Implementing one requires a supported correlation from accepted input to a terminal run result; session idle or the latest answer is insufficient evidence. The owner-only interface does not promise general multi-user authorization or per-session ACLs.

The [archived baseline](../../openspec/changes/archive/2026-12-22-baseline-roam-control/tasks.md) records the automated test results and coverage gaps identified during the OpenSpec baseline.
