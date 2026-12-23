# Tasks

## 1. Configuration and security

- [x] 1.1 Add persistent owner-only global, project and session launcher settings using the supported Pi settings mechanism; test persistence and server-side rejection of non-owner writes.
- [x] 1.2 Share validation between file and setting and resolve session → nearest project → enabled file → global → default for each list and launch; test precedence, empty lists, invalid inputs, unreadable files and file removal.
- [x] 1.3 Preserve ID re-resolution and launch authorization; test changed configuration between picker and launch and denied session access.

## 2. Settings interface and documentation

- [x] 2.1 Add a settings editor for launcher entries, including empty lists, validation errors and source priority and file inclusion indication; verify saving, override display and activation after file removal.
- [x] 2.2 Update `packages/app-launcher/README.md` with setting usage, precedence, trust boundary and rollback behavior; verify examples and paths against the implementation.

## 3. Integration

- [x] 3.1 Run the app-launcher tests and repository checks; verify the default and existing file-only configurations remain compatible.
