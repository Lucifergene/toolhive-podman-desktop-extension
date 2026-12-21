# ToolHive Podman Desktop Extension — Design

Date: 2026-12-16
Status: Approved approach, pending design review

## Intent and why

The user runs ToolHive (`thv` CLI v0.79.1) to manage MCP servers as containers under
Podman, but managing them means either a terminal or the separate ToolHive desktop app.
They want one place: **a Podman Desktop extension whose UI lives inside Podman Desktop**,
managing ToolHive workloads (MCP servers) like the Kind and Compose extensions manage
clusters and compose projects. The ToolHive desktop app must **not** be a dependency —
the extension should work whether or not it is installed.

Success looks like: open Podman Desktop → see MCP workloads with status → start/stop,
read logs, browse the registry, and launch a new MCP server → the resulting containers
are ordinary podman containers visible in Podman Desktop's container list.

## Verified facts (from the spike, 2026-12-16)

All of the following were tested live on the target machine (macOS, Apple Silicon,
podman 6.2.1 with a running podman machine, ToolHive v0.79.1):

1. **`thv serve` exposes a full REST API** (`/api/v1beta/...`): workloads
   (list/get/create/stop/restart/delete/logs/status), registry (list/search/refresh),
   groups, clients, secrets, health, version. OpenAPI spec at `/api/openapi.json`.
   End-to-end lifecycle verified: create `{"name":"spike-test","image":"mcp/fetch:latest"}`
   → status `running` → the workload appears as **three** podman containers
   (server + egress proxy + DNS sidecar, from ToolHive's network isolation) → stop →
   delete → all containers removed.
2. **A running ToolHive server is discoverable** via a state file:
   `~/Library/Application Support/ToolHive/server/server.json` on macOS
   (XDG-style `~/.local/state/toolhive/server/server.json` on Linux), containing
   `{url (unix socket), pid, nonce, started_at}`. The API answers over that unix socket.
3. **Single-instance enforcement**: `thv serve` refuses to start while another
   ToolHive server runs ("another ToolHive server is already running at ...").
   The extension must therefore **discover first, spawn only if absent**.
4. **Delete semantics**: `DELETE /workloads/{name}` alone (workload running) returned
   202 and the workload restarted. The correct sequence is `POST /workloads/{name}/stop`
   then `DELETE /workloads/{name}`. The UI must always stop-then-delete.
5. Workload state is shared: any `thv serve` instance sees the same workloads
   (state lives in a shared DB, `~/Library/Application Support/ToolHive/toolhive.db`),
   so the extension can drive a server spawned by the ToolHive app, or spawn its own —
   same view either way.
6. Podman Desktop's `@podman-desktop/api` (v1.31.0) provides everything needed:
   `provider.getContainerConnections()` (podman socket path), `process.exec`,
   `webview` panels, `commands`, `configuration`. Extensions run in the Electron main
   process and may use Node APIs (`child_process`, unix-socket HTTP) directly.

## Prior art (how existing extensions solve this)

- **Kind / minikube / kubectl-cli**: never bundle a binary in the extension image.
  They detect-or-download the CLI at runtime (GitHub releases → extension storage path,
  chmod 0o755) and exec it. Kind gets the podman socket from
  `provider.getContainerConnections()`, not from hardcoded paths.
- **AI Lab** (`containers/podman-desktop-extension-ai-lab`): monorepo
  `packages/backend` + `packages/frontend` + `packages/shared`; frontend is
  **Svelte 5 + `@podman-desktop/ui-svelte` + Tailwind**; webview talks to the backend
  via Podman Desktop's webview messaging API — the backend, not the webview,
  performs all I/O.

## Approaches considered (binary/deployment strategy)

1. **Detect existing `thv`, download on demand if missing** — *chosen.*
   Extension looks for `thv` in PATH, `~/.toolhive/bin/thv`, then its own storage dir.
   If absent, it offers a download from ToolHive's GitHub releases (Kind-installer
   pattern, per-OS/arch asset). Matches the community pattern; small extension image;
   works one-click for users without ToolHive; uses the user's own thv version when present.
2. **Bundle `thv` binary in the extension OCI image** — rejected. Requires a
   multi-platform image matrix (~50MB+/platform), freezes the thv version, and no
   real-world extension does this (Kind/minikube/kubectl-cli all download instead).
3. **Run ToolHive API server as a container** (socket-mount sibling pattern) —
   rejected. ToolHive's image is not published as a long-running API server;
   podman-VM socket plumbing is the riskiest path; no existing extension does this.

## Verified facts, part 2 (post-review checks, 2026-12-16)

Follow-up checks answering the design-review questions, from source and live tests:

7. **`thv serve --socket=<path>` exists** (`cmd/thv/app/server.go` flag: "optional
   Unix socket path (or Windows named pipe) that overrides host/port").
8. **A spawned server registers itself**: "the server writes a discovery file
   [server.json] on startup" (`pkg/api/server.go`). So an extension-spawned server
   is re-discoverable by later activations — and potentially by the ToolHive app.
9. **Socket resolution**: ToolHive honors dedicated env vars
   `TOOLHIVE_PODMAN_SOCKET` / `TOOLHIVE_DOCKER_SOCKET` / `TOOLHIVE_COLIMA_SOCKET`,
   then auto-discovers candidate sockets (XDG runtime, `/var/run/podman/podman.sock`,
   Docker Desktop paths, etc., per `pkg/container/docker/sdk/factory.go`). The
   ToolHive app's server found the user's podman machine socket with no help.
   Design: let thv auto-detect first; set `TOOLHIVE_PODMAN_SOCKET` (not
   `DOCKER_HOST`) from `provider.getContainerConnections()` only if auto-detect fails.
10. **The `nonce` in server.json is for discovery verification, not auth**: the
    server returns it in the `X-Toolhive-Nonce` health-check header; a client
    confirms the server answering `/health` is the one recorded in server.json.
    The extension should verify the nonce on discovery.
11. **Start = restart**: there is no separate start endpoint; `thv start` is an
    alias of `thv restart`. Verified live: create → stop (status `stopped`,
    workload record persists) → `POST /workloads/{name}/restart` (HTTP 202) →
    status `running`. So `startWorkload` maps to the restart endpoint.
12. **`GET /workloads/{name}/proxy-logs` exists** in the spec — the logs screen's
    proxy tab is implementable.
13. **Minimal create works**: `{"name": ..., "image": ...}` alone created a running
    workload; all other createRequest fields (env vars, group, port, transport,
    proxy mode, permission profile) are optional refinements for the Run form.
14. **Version floor** (my call): support `thv` v0.79+ (the verified line). On
    activation read `GET /api/v1beta/version`; if older or missing, warn and offer
    the in-extension download of a known-good release.

One item remains unverified: actually spawning our own `thv serve` while no other
server runs (the user's ToolHive.app server was live throughout the spike, and
ToolHive enforces single-instance). The code paths for `--socket` and discovery-file
writing are confirmed in source; the spawn path gets a smoke test as the first
implementation step. If it fails, fallback is `thv serve --host 127.0.0.1 --port <n>`
(plain TCP, verified flag set) with the same discover/write behavior.

**Ownership rule** (reviewer question 2): a server spawned by the extension becomes
the machine's ToolHive server. Verified from the ToolHive.app's bundled main-process
code: on launch the app always spawns its own `thv serve`; if another server is
already running it drops into an `already-running` error state — it does **not**
adopt the extension's server. So an extension-spawned server blocks the app until
Podman Desktop quits (extension kills its server on deactivate). MCP workload
containers are unaffected either way. The user approved this trade-off **with a
mitigation setting**:

- **"Connect-only" mode** (Settings toggle, default off): the extension uses any
  healthy discovered server but never spawns one. When none is running, the
  dashboard shows "No ToolHive server running" with a manual "Start server"
  button (explicit user consent to take the lock). With the toggle off, the
  extension spawns a server automatically when none is found.
- In both modes the extension kills only a server it spawned (tracked by PID
  recorded at spawn + nonce match).

Same shape as AI Lab. Two planes:

- **Backend plane** (`packages/backend`, TypeScript, runs in Podman Desktop's main
  process): owns the connection to a ToolHive API server and exposes an RPC-style API
  to the webview over Podman Desktop webview messaging.
- **Frontend plane** (`packages/frontend`, Svelte 5 + `@podman-desktop/ui-svelte`
  + Tailwind, rendered in a webview panel): all UI; performs zero direct I/O.

```
┌─────────────────────────────  Podman Desktop  ─────────────────────────────┐
│                                                                             │
│  ┌──────────────┐   webview messaging   ┌───────────────────────────────┐   │
│  │  Webview UI  │◄─────────────────────►│  Extension backend            │   │
│  │  (Svelte)    │                        │                                │   │
│  │  dashboard,  │                        │  1. discover/spawn thv serve  │   │
│  │  registry,   │                        │  2. proxy REST via unix sock  │   │
│  │  logs, run   │                        │  3. stream events to webview  │   │
│  └──────────────┘                        └──────────────┬────────────────┘   │
│                                                         │ unix socket HTTP    │
│                                              ┌──────────▼─────────┐          │
│                                              │ thv serve (REST)   │          │
│                                              │ (app's or spawned) │          │
│                                              └──────────┬─────────┘          │
└─────────────────────────────────────────────────────────┼────────────────────┘
                                                          │ podman socket
                                              ┌──────────▼─────────┐
                                              │ podman machine     │
                                              │ MCP workload ctrs  │
                                              │ + egress/dns ctrs  │
                                              └────────────────────┘
```

### Backend: server discovery and lifecycle

On activation (and on demand when the dashboard opens):

1. **Discover**: read the state file (`~/Library/Application Support/ToolHive/server/server.json`
   on macOS, `~/.local/state/toolhive/server/server.json` on Linux — resolved via the
   same XDG-state-home logic ToolHive uses). If it exists and the recorded PID is alive
   and `GET /health` answers on the recorded socket → **use that server**. Never kill it.
2. **Spawn**: if no healthy server exists, locate `thv` (PATH → `~/.toolhive/bin/thv`
   → extension storage). Spawn `thv serve --socket=<socket in extension storage>`
   (verified flag; falls back to `--host 127.0.0.1 --port <n>` TCP mode if the
   socket path misbehaves). Let thv auto-detect the container socket; only if that
   fails, set `TOOLHIVE_PODMAN_SOCKET` from `provider.getContainerConnections()`.
   Wait for `/health`, then re-read server.json (the server registers itself,
   finding #8) and verify the `X-Toolhive-Nonce` header matches (finding #10).
   **First implementation step**: smoke-test this spawn path — it's the one
   unverified piece (see Verified facts part 2).
3. **Binary acquisition** (only if `thv` is nowhere): offer a download from
   `github.com/stacklok/toolhive` releases (user picks a version, Kind-installer
   pattern: match release asset to OS/arch, write to `<extensionStorage>/bin`,
   chmod 0o755). If the user declines, the extension shows setup instructions.
4. **Teardown**: on extension deactivate, kill the server **only if the extension
   spawned it**. The ToolHive app's server is left alone.

### Backend: API surface to the webview

A small typed RPC layer (request/response + server-pushed events), roughly:

- `getWorkloads` → `GET /api/v1beta/workloads`
- `getWorkload(name)` / `getWorkloadStatus(name)`
- `stopWorkload(name)` → `POST /workloads/{name}/stop`
- `startWorkload(name)` / `restartWorkload(name)` → both map to
  `POST /workloads/{name}/restart` (restart on a stopped workload starts it;
  `thv start` is an alias of `thv restart` — finding #11)
- `deleteWorkload(name)` → **always** `stop` then `DELETE /workloads/{name}` (spike finding #4)
- `getLogs(name)` → `GET /workloads/{name}/logs` (+ proxy-logs)
- `listRegistry()` / `searchRegistry(query)` → `/api/v1beta/registry`
- `createWorkload(request)` → `POST /api/v1beta/workloads` (name, image, env vars,
  group, port, transport/proxy mode as the API allows)
- `getVersion` → `/api/v1beta/version`; `serverInfo` (spawned vs discovered, socket path)
- Events: workload created/stopped/removed (poll `GET /workloads` on an interval and
  diff — ToolHive has no push API; ~2s poll while the dashboard is visible)

### Frontend: UI (v1)

A single webview panel ("ToolHive") opened from the left navigation bar, plus
Podman Desktop dashboard status items. Screens:

1. **Workloads**: table of workloads — name, status badge (running/stopped/starting),
   image, URL, port, group; row actions: stop/start/restart, logs, delete
   (stop-then-delete, with confirm dialog). Refresh on poll events.
2. **Workload detail / logs**: tabbed log viewer (workload logs, proxy logs), status,
   metadata.
3. **Registry**: browse/search ToolHive registry entries; "Run" button pre-fills the
   create form.
4. **Run new server**: form — name, image (prefill from registry entry), env vars
   (key/value rows), group, port (optional). Submits `createWorkload`.
5. **Settings**: connection status (discovered vs spawned server, thv version,
   socket path), thv binary path override, download-thv flow if missing.

Design language: `@podman-desktop/ui-svelte` components so it looks native to
Podman Desktop, Tailwind for layout.

### Non-functional

- **Distribution**: OCI image (`FROM scratch` + `/extension`), installable via
   `podman desktop extension install <image>`. Catalog PR is a possible follow-up,
   not part of v1.
- **Monorepo**: pnpm workspaces, `packages/backend`, `packages/frontend`,
  `packages/shared` (RPC types), vite builds; CI later.
- **Poll-only** refresh (no webhooks in ToolHive's API today).

## Goals / non-goals / anti-goals

**Goals (v1):** everything in the UI list above, working against the user's existing
ToolHive setup on macOS; installable as a real extension image.

**Non-goals (v1, plausible later):** editing workload auth (OIDC/OAuth) configuration
UI; secrets management UI; client registration UI (thv clients); skills/AI-plugin
management; remote MCP proxies; Kubernetes/operator flows; Windows/Linux testing
(extension code is cross-platform by construction, but only macOS is verified).

**Anti-goals:** bundling the thv binary in the extension image; depending on the
ToolHive desktop app being installed or running (it's supported when present, never
required); letting the webview talk HTTP directly to thv serve (all I/O goes through
the backend proxy — avoids CORS and port-collision issues entirely).

## Constraints

- `thv serve` single-instance: the extension must not assume it owns the server.
- Workload containers appear in Podman Desktop's container list already (they're
  normal podman containers); the extension does not manage them via `containerEngine`
  — ToolHive owns their lifecycle.
- The spike verified macOS only; podman-socket resolution differs on Linux/Windows
  (use `provider.getContainerConnections()` rather than hardcoded paths).

## What's left to the builder (my calls unless overridden)

- Exact RPC message envelope and channel naming (mirroring AI Lab's is fine).
- Polling interval/strategy details.
- Svelte component decomposition.
- Error surfaces (toast notifications via Podman Desktop notification API).
- Test strategy: backend unit tests with a mocked ToolHive API (vitest), frontend
  component smoke tests; no e2e in v1.
