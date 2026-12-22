# Git and worktree management

**Status:** Research

**Idea:** Manage Git repositories and worktrees from Pi Roam.

**Open question:** Which Git and worktree operations would be most useful to have in Pi Roam first?

## Research: what exists today

- **Pi Roam already works in an existing checkout.** `pi:pi-roam` and `pi.coding` (Pi Docs IDs) describe projects as places with one default machine and start folder. The composer can choose a folder; changing project defaults does not move existing sessions. `pi.subagents` supports an explicit `{ folder, machine? }` per conversation, and `pi.terminals` opens at the session location by default. With the relevant access and tools, users or agents can provision a linked worktree manually with Git and point a session or subagent at it.
- **Review exists; lifecycle management is the gap.** `pi.git` discovers the repository containing the chosen conversation folder on its machine. `pi.vcs` shows one repository at a time, with diff ranges and line comments; the conversation picker can review a subagent working in a different checkout. The Git backend is read-only and infers its base from default-branch refs; this is not necessarily the ref a task branched from. Changes is not a staging/publishing UI or a repository picker for a multi-repo folder. A plain parent containing several Git repos does not by itself give the current backend an aggregate to review.
- **Not found in the installed built-ins reviewed:** first-class worktree inventory, provision/adopt/remove flows, checkout ownership or cleanup tied to sessions, or coordinated multi-repo task folders. The shipped `plugins/git/` is a review backend (`backend.ts`, `git-run.ts`); the worktree mention in `plugins/sessions/location-page.tsx` treats it as an already chosen folder. Coding archive/delete manages Pi places; it should not be treated as a Git cleanup command. Terminal programs can outlive a browser disconnect (`pi.terminals`), so an absent browser is not proof a checkout is idle.

## Orca reference points

- [Worktrees](https://orca.dev/docs/model/worktrees): separate checkout and branch per task, selectable start ref, background provisioning with progress/retry, review against the start ref, and explicit deletion with failure recovery. Files and index are separate per checkout, but Git refs/config are shared; this is not a security sandbox. Orca can also copy ignored files or link shared directories. Those conveniences can move secrets or let edits affect the primary checkout, so they are not prerequisites for isolation.
- [Multi-repo projects & task folders](https://orca.dev/docs/model/multi-repo-projects): explicit members or discovery from a parent, selected repositories assembled under a task root, separate base/remote per member, aligned task branch names, and source control and PR rollups. Host folder mappings do not sync files. Linked plain files/folders may be live writes to originals. Useful later, but it adds membership snapshots, path and permission checks, and partial-failure handling across independent repos rather than one Git transaction.

## Candidate MVP (not a decision)

1. **List and open** linked worktrees for a Git-backed project on This device; show path, branch or detached state, missing/locked state, and whether Pi created it. Use Git's inventory (see [git-worktree](https://git-scm.com/docs/git-worktree)), not a folder scan. Open an existing checkout in a new session without claiming cleanup ownership.
2. **Create and start** a session in a new checkout: pick an already available local ref or remote-tracking ref, show the resolved commit and target path/branch, then create in a designated root. Start only once Git succeeds; show progress, actionable failure, and safe retry. Record source repo, machine, checkout path, branch and resolved start commit; reconcile Git state if checkout creation succeeds but session creation fails. No implicit fetch, base reset, setup scripts, or copying ignored files. Keep the existing review base initially unless a task-base override is explicitly added and labeled.
3. **Remove explicitly** for Pi-created checkouts only, with a preview and fresh checks for active references, dirty/untracked/ignored files, and Git locks. Keep the branch by default; no force or automatic deletion on archive. Refuse uncertain or unsafe cases and leave failures visible for retry. External checkouts remain openable, not deletable through MVP.

## Integration and validation

- Candidate entry points: a Coding rail action via `CodingRailActions` (`pi.coding`, `pi:ui-extension-points`) and the existing start flow. Reuse session folder/machine routing and Changes; avoid a second editor or review UI. Compare a project-owned registry with session-owned metadata before choosing: several sessions, subagents or terminals may use the same checkout. Keep Git as the authority for existence and branch occupancy and Pi metadata as the authority for Pi ownership.
- Separate mutating operations from `pi.git`'s read-only review contract. Enforce place authorization plus machine Use/Work at operation time, canonicalize repo and target paths, use structured Git invocation, and decide how to handle repository hooks and filters before enabling checkout on untrusted repos. Serialize conflicting operations by underlying repo, recheck state just before mutation, and make interrupted operations reconcilable rather than blindly retrying.
- Acceptance checks: two sessions from one project edit different checkouts and each reviews the correct files; no primary checkout changes; branch/path collisions and interrupted create are recoverable; dirty/ignored files, external worktrees, active users and insufficient permissions block removal as intended. Test linked-checkout path resolution, including review from a subfolder and with Read-only machine access (`pi.vcs` requires the repo root to be in the session's reachable folders).
- Later: validate SSH/machine mappings, then consider explicit multi-repo members with a manifest of repo, path, base and checkout per task. Start with a per-repo review selector and visible partial provisioning/cleanup states before batch staging, push or PR rollups. Avoid live links by default; decide separately how to supply shared task files and credentials.

## Open questions

- Is the first user need parallel sessions, parallel subagents, or simply opening existing worktrees? Should a checkout belong to a task independent of sessions, or to a project/session by default?
- Where do managed paths live, and what happens after an external move, prune or branch rename? How do we identify active references across sessions and processes that Pi cannot see?
- Which comparison should Changes show by default: upstream merge base or pinned start commit? What happens after rebasing or stacking tasks?
- Which remote/multi-repo use case justifies the next increment? Must branch names align, and what is acceptable recovery when only some repos succeed?

**Research limits:** Both linked Orca pages returned successful cached Exa results; the worktrees excerpt ends partway through the sidebar section. Orca behavior is based on docs, not a hands-on run. Pi findings are from plugin docs and a targeted scan of the installed build (202612200035), not an exhaustive audit of custom plugins or runtime tests on local/remote machines.
