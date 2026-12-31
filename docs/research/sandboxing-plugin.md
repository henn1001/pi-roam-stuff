# Sandboxing

**Status:** Research

## Goal

Contain agent workloads (commands, file I/O, terminals, and outbound network) with real OS/VM isolation so a session cannot access arbitrary host files, credentials, or internal networks.

Tool switches, allowlists, and `cwd` conventions are useful hygiene, not containment.

## What the plugin should offer

- **Isolated machine backend** — selectable per project or session (subagents inherit it).
- **Explicit host folder mounts** — opt-in only, read-only by default, with explicit guest paths. No automatic mount of `$HOME` or Pi state directories.
- **Controlled network egress** — HTTP(S) host allowlist with default-deny option and internal/LAN/loopback blocking.
- **Secret isolation** — inject secret values only on outbound HTTPS requests to approved hosts; keep real values out of the guest environment.
- **Resource & lifecycle controls** — configurable CPU, memory, disk, idle timeout; Start, Stop, Restart, Reset system disk.
- **Fail-closed behavior** — if the sandbox runtime is unavailable or fails to start, refuse to run rather than falling back to the host.
- **Separate permissions** — separate agent **Work** (use sandbox) from **Inspect** / **Manage** (create, configure, reset). Only people supply secret values.

## Reference: `badlogic/pi-roam-gondolin` (`0.1.0`)

Cloned at `.ref/pi-roam-gondolin/`.

- **Runtime:** Local Linux microVM (Alpine 3.23 guest) running a static `pi-env` daemon.
  - Linux x86-64: krun/KVM
  - Linux arm64: QEMU/KVM
  - Apple silicon: krun/Hypervisor.framework
  - Intel macOS: QEMU/HVF
  - Windows: unsupported
- **Pi Roam integration:** Registers a sandbox machine backend. Selecting it routes **bash, file tools, Files UI, terminals, process execution, and machine-scoped fetch** into the guest. Host-side MCP servers, port forwards, and other plugin tools are **not** automatically moved inside the VM.
- **Storage:** Persistent QCOW2 system disk per sandbox; tmp/cache/log are memory-backed; opt-in host folder mappings (RO by default, RW optional).
- **Network & secrets:** HTTP(S)-only egress proxy with per-request host allowlist, internal-address blocking, TLS interception via guest-trusted CA. Empty allowlist denies egress. Secret placeholders stay in guest env and are substituted only on outbound HTTPS requests to designated hosts. Git over SSH is unsupported.
- **Defaults & controls:** 2 GiB RAM, 2 CPUs, 8 GiB disk, 15 min idle stop. Exposes Start, Stop, Restart, Reset system disk, and Try it.
- **Limits & dependencies:** Gondolin `0.15.0`, `pi-env` `1.11.0`, Node `>=26.15.1`, Pi Roam 1.13+ for agent tools (1.12 without agent tools). Linux requires `/dev/kvm`. A Pi crash stops VMs immediately and can lose unflushed writes.

## Other approaches compared

| Approach | Boundary | Trade-off |
|---|---|---|
| Tool switches / allowlists | None (policy only) | Cheap defense in depth, not OS isolation. |
| Rootless namespaces (Bubblewrap / OCI) | Mount/PID/IPC/net namespaces; shared host kernel | Lightweight on Linux, but configuration-heavy and shares the host kernel. |
| gVisor | Userspace kernel interposing syscalls | Smaller direct kernel surface than containers; compatibility/overhead trade-offs. |
| MicroVM (**Gondolin** / Firecracker) | Guest kernel + hardware virtualization | Strongest separation for local execution; requires `/dev/kvm` on Linux (no Windows host). |

## Open questions

- Does `pi-roam-gondolin` cover all routes needed (especially MCP servers and git-over-SSH)?
- Should sandboxing be an opt-in machine per session (Gondolin's model) or a lockable admin policy that forbids switching back to an unrestricted machine?
- Is HTTP(S)-only egress with host allowlist sufficient, or do workflows require SSH/raw TCP?
