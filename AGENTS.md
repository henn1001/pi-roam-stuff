# Repository context

- Do not modify upstream Pi Durable or Pi Roam's built-in plugins. Work within this repository and document upstream limitations instead.

- When changing a plugin, read its package README for its operational and security boundaries. The repository is installed as one Pi plugin source; plugins are enabled individually.
- When working from a note in `docs/`, check its status: research and historical proposals are not necessarily implemented behavior. For implemented features, the package README is the current reference.
- When changing the Roam Control CLI, run its Python tests as described in `packages/roam-control/README.md`; the npm check covers the TypeScript plugin, not the CLI.
- When writing OpenSpec specs, use `openspec/specs/<plugin>/<capability>/spec.md`; preserve that capability path in change deltas.
