# Changelog

## 1.0.1 — 2026-12-27

- Added DSH 0.4 support (`engines.dsh: ^0.4.0-rc.1`).
- Migrated the Host workspace check to `workspaceRegistry.resolveByPath()` for the workspace environment model.
- Migrated the Client service injection key from `remote.skills` to `remote:skills`.
- Fixed one-click launch to submit the invoking prompt through the Session Controller API (`beginSubmission` + `prompt`) before navigating to the new conversation.
- Added explicit Client module dependency declarations and a bilingual locale/icon for Plugin Manager.

## 1.0.0 — 2026-12-20

- Initial release: persistent **Skills** sidebar entry, live workspace/preset-aware skill catalog, and one-click new-session skill launch.
