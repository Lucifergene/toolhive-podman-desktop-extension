# ADR 0002: ToolHive server lifecycle — discover, adopt, spawn

## Status

Accepted — 2026-12-16

## Context

`thv serve` enforces single-instance: it refuses to start while another
ToolHive server runs. A running server is discoverable through a state file
(`server.json`: socket URL, PID, nonce) and verifies itself by returning the
nonce in the `X-Toolhive-Nonce` health header. The ToolHive desktop app
always spawns its own server and never adopts one it didn't start, while
workload state lives in a shared database — any server instance sees the
same workloads. The extension must work whether or not ToolHive (the CLI or
the app) is installed.

## Decision

- **Discover first, spawn only if absent.** On activation, look for
  `server.json` and verify the nonce over `/health`; adopt an existing
  server instead of spawning a second one.
- **Spawn on a short socket path** (`/tmp/toolhive-ext-<uid>.sock`) to stay
  within the macOS socket-path limit; stop the extension-spawned server on
  deactivation.
- **Detect or download `thv`** (Kind-extension pattern): PATH, then
  `~/.toolhive/bin`, then the extension's own storage; offer a per-OS/arch
  download from GitHub releases when missing. Never bundle the binary in
  the extension image.
- **Version floor v0.79**, read from `/api/v1beta/version`; older versions
  warn and offer the built-in download.
- **`toolhive.connectOnly` setting** opts out of spawning entirely.
- Let `thv` auto-detect the container runtime socket; pass
  `TOOLHIVE_PODMAN_SOCKET` through only when needed.
- API mapping: `start` maps to the `restart` endpoint (ToolHive has no
  separate start), and deletion is always **stop-then-delete**.

## Consequences

- The extension coexists with ToolHive.app: it adopts the app's server when
  present, and the app refuses to start while the extension's server runs
  (until deactivation) — accepted, since state is shared either way.
- Works one-click for users without ToolHive, at the cost of maintaining a
  downloader.
- Stop-then-delete means deletes are two API calls; skipping the stop step
  makes a running workload restart instead of disappearing.
