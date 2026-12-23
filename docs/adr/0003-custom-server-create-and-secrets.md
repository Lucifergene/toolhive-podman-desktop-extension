# ADR 0003: Custom local-server creation and secrets handling

## Status

Accepted — 2026-12-21 (supersedes the UI/local-create scope of ADR 0001's
source design; lifecycle decisions in ADR 0002 unchanged)

## Context

Users need to configure and launch local MCP servers — matching ToolHive
Studio's local-server setup (package-manager launches, env values, secrets,
arguments, volumes, proxy settings, network isolation) — without the
extension embedding Studio's React UI or growing a second runtime
dependency. Raw secret values must never leak into extension state, browser
storage, logs, or error text.

## Decision

- **Recreate Studio's behavior inside the extension's own Svelte/RPC/backend
  structure** (chosen over embedding Studio's React UI, and over deferring
  with a compact static form).
- Navigation: **MCP Servers**, **Registry**, **Settings**; Podman Desktop's
  host typography and light/dark surfaces, restrained ToolHive teal accent,
  official ToolHive mark for the icon.
- One accessible create dialog with **Configuration** and **Network access**
  tabs. Server types: Docker image or package manager (`npx://`, `uvx://`,
  `go://` protocol-qualified image references). Transport selects
  stdio/sse/streamable-http with derived proxy modes.
- **Secrets:** raw values exist only in form memory until submit; the
  backend stores them through ToolHive's secrets API *before* creating the
  workload, and the create request carries only secret references. Failed
  creates keep the stored secret (it may predate the request or be shared)
  and report a sanitized failure. Secret inputs are masked.
- **Backend-owned asynchronous create:** the RPC kick-off returns within the
  10-second message boundary; progress/failure surfaces via
  `getServerInfo().creates`, like the registry create flow.
- **Native volume picker as a polled operation:** Podman Desktop's
  `showOpenDialog()` waits for user interaction, so it must never be awaited
  inside a normal RPC call (10-second timeout). The backend starts the
  picker as an owned operation that immediately returns an operation ID and
  exposes a short-poll status RPC (`pending` / `selected(path)` /
  `cancelled`); the frontend consumes a selected result once and marks the
  operation abandoned when its form closes. A late completion must never
  populate a different form, and operation records expire after a bounded
  lifetime.
- **Registry truthfulness:** counts come from the response, provenance only
  from fields the API actually provides; no fabricated image fields, and
  entries without runnable local images are not offered a local Run.
- Optional capabilities unsupported by the connected ToolHive version
  disable only the affected control with the required version stated.

## Consequences

- More form surface and tests than a minimal form, but a single UI stack
  with no Studio coupling and a consistent typed-contract path.
- Secret lifecycle has sharp edges by design: a stored-but-unused secret
  after a failed create is the safe failure mode.
- Network isolation options map directly onto ToolHive v0.80's
  `network_isolation` create-request shape.
