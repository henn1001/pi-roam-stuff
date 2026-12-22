# Pi Roam agent sandboxing

**Status:** Research

**Recommendation:** Prototype a Linux-only, explicitly selected isolated machine with an offline execution profile. Treat this as containment of workloads on that machine, not as a promise that the entire session is sandboxed. An enforced session mode needs a fail-closed rule for every route from the agent to host resources, including routes that do not use the chosen machine.

## What exists today

- `pi:pi-roam` describes place/thing roles, inherited settings and overrides, and the machine and folder on which a session works. Roles and Work permissions authorize Pi operations; the working directory is not a filesystem boundary. `pi:writing-plugins` describes admin locks and run restrictions for kinds (including machine/provider interfaces). Those decide what may be configured or called, not which paths or sockets an approved process can access.
- In installed build `202612200035`, `plugins/tools/worker.ts` assembles and rechecks coding tool switches; `plugins/tools/contract.ts` defines the switches and read/bash output limits. Neither tool visibility nor output truncation contains an admitted process. `plugins/harness/codemode.ts` uses a QuickJS VM in a worker thread per script, with a heap cap. That isolates script evaluation; a tool invoked from the VM still executes with its own backend authority.
- `plugins/environments/contract.ts` declares `MachineV1`; `plugins/environments/contract.worker.ts` exposes machine process, fetch and upload registries. `plugins/environments/this-device.ts` configures the local machine and `plugins/environments/node-process.ts` uses Node spawn. A process group/watchdog is lifecycle management, not filesystem, PID visibility or network isolation. `plugins/terminals/host.ts` uses a location folder for terminal cwd; terminal handling needs its own coverage check rather than assuming a bash wrapper covers it.
- `plugins/mcp/connection.ts` describes a shared server-side connection and policy checks on opening/reopening it. Host-side programs and URL calls are separate authority paths from sandboxed command execution. Also inventory machine/file-backed MCP, file panes and mentions, uploads, Git/diffs, prompt and skill loading, model tools, ports, host bridge, and plugin management. This is a coverage checklist, not a claim that all routes bypass the machine today.

## Approaches

| Approach | Boundary and trade-off |
|---|---|
| Switches, allowlists, narrower tools | Cheap and useful defense in depth, but not OS containment. A filtered tool set is only as safe as the capabilities of the tools left on. |
| Rootless Linux namespaces (Bubblewrap or a hardened rootless OCI runtime) | Mount/PID/user/IPC/network separation with the host kernel still trusted. Bubblewrap is a mechanism, not a security policy; mounts, environment, inherited descriptors, devices and network must be chosen explicitly. OCI adds image and lifecycle tooling, but also runtime configuration and integration work. Neither makes a writable host bind mount safe. |
| gVisor | Userspace kernel interposes the workload's system calls, shrinking direct host kernel exposure compared with ordinary containers; compatibility and overhead need measurement. |
| Firecracker microVM / dedicated VM | Guest kernel and hardware virtualization boundary; stronger separation from the host kernel interface, but requires virtualization support and more image, storage, networking and lifecycle work. A dedicated remote machine can simplify initial Pi integration; SSH is transport, not isolation, and a shared remote account is not a per-session boundary. |

## Proposed MVP (not implemented)

1. Owner provisions one Linux backend and an immutable runtime image. Bind an isolated machine instance to one project/session scope, with subagents inheriting it. Start with disposable private workspace storage seeded by an explicit import; export reviewed changes explicitly. No general read-through into the host project or home. Keep Pi, provider credentials and the execution broker outside the sandbox.
2. Use a trusted launcher to put workloads into separated process, mount, IPC and network namespaces, expose only the runtime and workspace, scrub the environment and close inherited descriptors. No host services via sockets, no host credentials, devices or runtime control sockets. Default to no external network, including no host loopback or LAN connectivity. Prebundle dependencies rather than giving commands unrestricted package downloads. Add CPU, memory, process, disk and wall-clock limits independently of tool output limits. Unsupported runtime or failed setup means no execution, never local fallback.
3. First support coding reads/writes/edits and commands only after both direct file operations and subprocesses are verified to target the sandbox storage. Keep terminals, MCP, ports and other unverified routes unavailable in the isolated profile. If the existing machine extension seams cannot cover these first routes, narrow the pilot to dedicated sandbox tools with stock routes disabled, or use a dedicated VM; do not silently emulate confinement by checking cwd. Keep trusted UI and model traffic outside the sandbox, with explicit policy for what data may leave via tools and prompts.
4. Validate with benign boundary probes: host-only file and symlink fixtures, parent environment/FD fixtures, host process visibility, host/LAN/Internet reachability including DNS, sandbox-to-sandbox separation, and cleanup on cancel/restart. Test rejected machine changes, session overrides, child sessions/subagents, disabled routes and launcher failure. Record effective profile, denied routes and lifecycle events without logging secrets.

## Plugin authority versus product guarantee

A trusted plugin can own settings and UI, use declared policy hooks, implement a machine/backend or expose narrow sandbox-only tools, and arrange OS enforcement for operations it actually dispatches through its launcher. The kernel/runtime does the enforcement. The plugin should be in the trusted computing base, not itself assumed isolated. Admin disabling alternate tools is reasonable for a pilot; a session-local toggle or instruction is not an unbypassable requirement.

No universal interception or fail-closed session guarantee was established in this review. For a product guarantee, core or the relevant built-ins must bind an admin-controlled isolation requirement to session creation, resume and delegation, and check it at each privileged dispatch boundary (including direct file APIs, PTYs, MCP and host-side network brokers). Unknown integrations should be denied unless explicitly approved and routed. Prevent a session from selecting an unrestricted machine, re-enabling host tools, changing policy or applying plugins to escape that requirement. Prefer shared enforcement and capability checks over duplicating logic in each tool; use existing extension points wherever they can enforce that invariant. This does not aim to contain a malicious Pi owner or malicious installed server plugin.

## Open questions

- Which published machine contracts actually cover all coding file I/O, commands and PTYs, and what session identity reaches each backend? Can location switching and child creation be locked using current policy alone?
- Is the unit of isolation a session, project, or person? What survives restart, and how do shared edits, diff review and artifact export work without broad host mounts?
- Which brokers must remain available (models, uploads, dependencies), who approves them, and how are quotas, credentials and allowed destinations enforced? Offline commands do not prevent exfiltration through approved tools or model calls.
- Which Linux distributions support the rootless setup under their user-namespace policies? What workload compatibility or trust requirement would justify gVisor or a VM instead?

## Sources and limits

Pi docs: `pi:pi-roam`, `pi:writing-plugins`. Source paths above are relative to the installed `@earendil-works/p4` package in build `202612200035`. External references retrieved via Exa (all three fetches succeeded, cached): [Bubblewrap](https://github.com/containers/bubblewrap), [gVisor architecture](https://gvisor.dev/docs/architecture_guide/intro/), [Firecracker](https://firecracker-microvm.github.io/). This was a targeted source/contract review and design comparison, not an exhaustive call-graph audit, runtime test, deployment verification or implementation.
