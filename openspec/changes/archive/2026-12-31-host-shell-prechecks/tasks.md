# Tasks

## 1. Use Pi's host shell

- [x] 1.1 Replace the Linux/Bash probe and fixed argv in `packages/automation/precheck.server.ts` with Pi's string execution on the existing target. Review the diff against Pi's execution contract: the exact folder, timeout, clean environment, capped output, and launch/timeout/unknown outcomes are preserved without POSIX-only path checks or shell probing.
- [x] 1.2 Version the approval identity for the new execution mode without changing the stored schema. Review the save, resume, and launch paths to confirm old approvals fail closed and a confirmed save writes the new identity. Keep owner and machine Use checks intact.
- [x] 1.3 Update editor labels and `packages/automation/README.md` for host-shell commands, missing-shell failures, and reapproval. Review current copy for any remaining Linux-only, fixed-Bash, or platform timeout guarantees. Run `npm run check --workspace henn1001-automation`; do not add or run platform-specific tests for this change.
