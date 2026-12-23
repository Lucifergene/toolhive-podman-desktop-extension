# ADR 0001: Monorepo structure and typed RPC contract

## Status

Accepted — 2026-12-16

## Context

The extension needs code in two different worlds: a backend running in
Podman Desktop's Electron main process (Node APIs, `@podman-desktop/api`,
unix-socket HTTP to ToolHive) and a webview UI rendered in a sandboxed
browser context. The two communicate only through Podman Desktop's webview
messaging bridge. Existing Podman Desktop extensions (AI Lab, Kind) follow
a `packages/backend` / `packages/frontend` / `packages/shared` split, with
the backend performing all I/O and the frontend staying thin.

## Decision

Adopt an npm-workspaces monorepo with three packages:

- **`packages/backend`** — extension backend and the *extension manifest*:
  its `package.json` is what Podman Desktop reads (`main: ./dist/extension.js`,
  `contributes`, engines). It may use Node APIs directly.
- **`packages/frontend`** — Svelte 5 + Tailwind CSS + tinro router, bundled
  into `packages/backend/media` at build time. No direct I/O; it talks to the
  backend exclusively through the shared contract.
- **`packages/shared`** — the typed RPC contract (`ToolHiveApi`,
  `MessageProxy`, request/response types). Both sides import from here; it is
  the single place a capability is defined before it exists anywhere else.

All ToolHive REST calls, process spawning, secret storage, and filesystem
access stay in the backend. New capabilities flow shared → backend →
frontend, in that order.

## Consequences

- One contract to review per feature; the webview cannot grow backdoor I/O.
- The root `package.json` is a private build orchestrator only — the
  backend package carries the extension identity.
- Cross-package type changes require touching all three packages, which is
  the intended friction for contract changes.
