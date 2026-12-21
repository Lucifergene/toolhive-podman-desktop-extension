<!-- /autoplan restore point: "/Users/akundu/Desktop/AIOpenShift/toolhive-podman-desktop-extension/.gstack/tmp/autoplan/no-branch-autoplan-restore-20261216-225344.md" -->

## Implementation plan

# ToolHive Podman Desktop Extension Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Podman Desktop extension whose webview UI manages ToolHive MCP-server workloads through a `thv serve` REST API, discovering or spawning the server and never depending on the ToolHive desktop app.

**Architecture:** Three-package npm-workspaces monorepo (scaffolded from `podman-desktop/extension-template-full`): `packages/backend` (extension entry, server discovery/spawn, unix-socket REST client, RPC implementation), `packages/frontend` (Svelte 5 webview UI with tinro routes), `packages/shared` (RPC interface + domain types + MessageProxy). The webview performs zero direct I/O; all calls go through the backend RPC proxy to `thv serve`.

**Tech Stack:** TypeScript, Svelte 5, `@podman-desktop/api` (devDep 1.31.0), tinro, Tailwind, vitest, vite, npm workspaces, Node 24.

**Spec:** `docs/superpowers/specs/2026-12-16-toolhive-podman-desktop-extension-design.md`

## Global Constraints

- thv version floor: **v0.79.0** (spec finding #14). Warn below it; never hard-fail activation.
- Deletes are always **stop-then-delete**: `POST /workloads/{name}/stop` then `DELETE /workloads/{name}` (spec finding #4).
- `start` = `restart`: no separate start endpoint exists (spec finding #11).
- The extension **kills only a server it spawned**, identified by the PID recorded at spawn (spec, ownership rule).
- Connect-only mode (spec, approved toggle): configuration key `toolhive.connectOnly`, default `false`. When `true`, never spawn — show a manual "Start server" action instead.
- When spawning, set env `TOOLHIVE_SKIP_DESKTOP_CHECK=true` (mirrors what ToolHive.app itself sets) and inherit the rest of `process.env` so thv auto-detects the container runtime socket (spec finding #9). Only if thv auto-detect fails may the caller set `TOOLHIVE_PODMAN_SOCKET`.
- No HTTP from the webview; all I/O through the shared RPC proxy.
- Tests: vitest — Node env for backend/shared, jsdom (or happy-dom) env for frontend component tests, `__mocks__/@podman-desktop/api.ts` for the extension API. No e2e in v1.
- macOS is the verified platform; keep Linux/Windows path branches where trivial, don't test them.
- Commit after every green test cycle; conventional commits (`feat:`, `test:`, `chore:`).
- Extension id: `toolhive`; display name "ToolHive"; publisher `akundu` (user adjusts before publishing).

## Review Focus

Most likely failure modes the task tests don't already pin — each gets a test in the owning task:

1. **Stale `server.json`** (recorded pid dead, socket file gone): discovery must return `undefined`, not throw or hang → Task 5 test `discovers nothing when pid is dead`.
2. **Server dies mid-session**: RPC calls must reject with a typed error the UI can banner, not spin forever → Task 7 test `api-impl surfaces connection error`.
3. **Workload stuck in `starting`**: status must be polled and rendered as pending, never assumed `running` after create → Task 9 test `renders starting status as pending badge`.
4. **Create with duplicate name**: API 4xx must surface as a rejection the Run form shows inline, not an unhandled crash → Task 11 test `shows error when create rejects`.
5. **`connectOnly` is on and no server exists**: `ensureServer()` must resolve to `{mode:'none'}` and the dashboard must render the manual-start empty state → Tasks 6 and 9 tests.

---

### Task 1: Scaffold from extension-template-full

**Files:**

- Create: whole repo (from template `podman-desktop/extension-template-full`, tag/latest main)
- Modify: root `package.json`, `packages/backend/package.json`, `packages/frontend/package.json`, `Containerfile`, `README.md`
- Commit alongside: `TODOS.md` (deferred env-var edit item) and `docs/` (spec + plan) — `git add -A` covers them; keep them out of the template-overwrite step

**Interfaces:**

- Consumes: nothing (greenfield)
- Produces: buildable monorepo where `npm run build` emits `packages/backend/dist/extension.js` and `packages/frontend` assets; `npm test` runs vitest in all three packages; `git` repository initialized.

- [ ] **Step 1: Scaffold the repo**

```bash
cd /Users/akundu/Desktop/AIOpenShift/toolhive-podman-desktop-extension
git init
# download a PINNED template revision (not git clone — no shared history; pin so a
# mid-implementation template change cannot silently alter the scaffold)
TEMPLATE_SHA=$(gh api repos/podman-desktop/extension-template-full/commits/main --jq .sha)
curl -sL "https://github.com/podman-desktop/extension-template-full/archive/${TEMPLATE_SHA}.tar.gz" | tar xz --strip-components=1
echo "template pinned at: ${TEMPLATE_SHA}"  # record this SHA in the scaffold commit message
```

Rename every `helloworld`/`HelloWorld`/`Hello World` occurrence to `toolhive`/`ToolHive`/`ToolHive` across the three package.json files (names `toolhive-backend`, `toolhive-frontend`, `toolhive-shared`; backend `displayName: "ToolHive"`), `Containerfile` labels (`org.opencontainers.image.title="ToolHive"`, `description="Manage ToolHive MCP servers"`, `vendor="akundu"`, `io.podman-desktop.api.version=">= 1.12.0"`), and webview panel id `'helloWorld'` → `'toolhive'` in `packages/backend/src/extension.ts`. Bump `@podman-desktop/api` devDep to `1.31.0` in backend + frontend. Keep the template's `RpcExtension`/`RpcBrowser` `MessageProxy.ts` and `__mocks__/` as-is.

- [ ] **Step 2: Verify build and tests**

Run: `npm install && npm run build && npm test`
Expected: all three builds succeed; vitest passes (template ships passing MessageProxy spec).

- [ ] **Step 2b: Early shape verifications (30 min, de-risks Tasks 4 and 13)**

Against the live reference server (unix socket from `server.json`): `curl --unix-socket <sock> http://localhost/api/v1beta/registry` → record the exact response shape; `POST /api/v1beta/workloads` a throwaway → record the create response body (or confirm 202-empty); against an already-stopped throwaway workload → `POST .../{name}/stop` → record the exact stop-on-stopped status/body. Against GitHub: `gh api repos/stacklok/toolhive/releases/latest --jq '.assets[].name'` → record the real asset naming for darwin/arm64. **Fallbacks when unavailable:** no live server → read the handlers + swagger from the toolhive source at the version tag (`raw.githubusercontent.com/stacklok/toolhive/v0.79.0/...`); no `gh` auth → use the local spike data (the session spike of 2026-12-16 verified the workloads/registry endpoints against the live v0.79.1 server). Write all answers into the plan's Notes for the implementer before Task 4 begins.

- [ ] **Step 3: Commit**

```bash
git add -A && git commit -m "chore: scaffold toolhive extension from extension-template-full"
```

---

### Task 2: Shared contract — domain types and ToolHiveApi interface

**Files:**

- Create: `packages/shared/src/types.ts`, `packages/shared/src/toolhive-api.ts`
- Test: `packages/shared/src/types.spec.ts`
- Delete: `packages/shared/src/HelloWorldApi.ts` (template leftover)

**Interfaces:**

- Consumes: `MessageProxy.ts` (template, unchanged)
- Produces (consumed by Tasks 7, 8, 9–13):
  - `types.ts`: `Workload { name: string; package: string; status: 'running' | 'stopped' | 'starting' | string; url?: string; port?: number; group?: string; created_at?: string }`; `RegistryServer { name: string; description?: string; image?: string; repository?: string }`; `CreateWorkloadRequest { name: string; image: string; env_vars?: Record<string,string>; group?: string; proxy_port?: number }`; `ServerInfo { mode: 'discovered' | 'spawned' | 'none'; socketPath?: string; thvVersion?: string; versionBelowFloor?: boolean; pid?: number; lastError?: string; noBinary?: boolean; reason?: 'no-binary' | 'spawn-failed' | 'spawn-timeout' | 'lock-race'; installState?: 'downloading' | 'verifying' | 'done' | 'failed'; installError?: string }` (structured `noBinary`/`reason` fields — never gate UI behavior on `lastError` message text; `reason` is the machine-readable failure class Task 13's download hint and the notification copy branch on) (Tasks 12–13 later add `getConfiguration(section)`, `updateConfiguration(section, values)` and `installThv()` to this interface — Task 2 defines the v1 core only); `LogsPayload { name: string; logs: string }`.
  - `toolhive-api.ts`: `export interface ToolHiveApi { getWorkloads(): Promise<Workload[]>; getWorkloadStatus(name: string): Promise<{ status: string }>; stopWorkload(name: string): Promise<void>; startWorkload(name: string): Promise<void>; restartWorkload(name: string): Promise<void>; deleteWorkload(name: string): Promise<{ stopIssued: boolean }>; getLogs(name: string): Promise<LogsPayload>; getProxyLogs(name: string): Promise<LogsPayload>; listRegistry(): Promise<RegistryServer[]>; searchRegistry(query: string): Promise<RegistryServer[]>; createWorkload(request: CreateWorkloadRequest): Promise<{ name: string }>; getServerInfo(): Promise<ServerInfo>; startServer(): Promise<{ starting: true }>; }`
  - **Short-lived RPC contract (the template MessageProxy hard-rejects any RPC call exceeding 10s — verified against the template source — so every method must return well inside it):** `deleteWorkload` resolves as soon as stop is issued (`{stopIssued: true}`) and NEVER waits for stopped — the frontend drives the wait; `startServer` resolves `{starting: true}` immediately — the frontend polls `getServerInfo` for the outcome; `installThv` (Task 13) is kick-off + polling via `ServerInfo.installState`, never a single long call. `createWorkload` resolves `{name}` and does not depend on the response body.
  - **Error envelope across the RPC boundary (the template MessageProxy flattens a rejected error to its message string — `err.name` cannot survive it — verified against the template source):** `ToolHiveApiImpl` rejects with a serializable plain object `{ name: string; message: string; status?: number; socketPath?: string; reason?: string }` (the typed class's `toJSON()`/shape), and the frontend `client.ts` hydrates that object into the shared typed error classes before rethrowing, so downstream `err.name` matching works. Pinned by a round-trip test through the ACTUAL template MessageProxy (extend `MessageProxy.spec.ts`): backend rejects `ToolHiveConnectionError` → frontend catches a hydrated `ToolHiveConnectionError` with matching name and message.
  - `types.ts` also defines the four typed error classes in `packages/shared` (both backend and frontend import them; the frontend matches on the serialized `err.name` — `instanceof` does not survive the RPC boundary): `class ToolHiveApiError extends Error { constructor(public status: number, public body: string) }` (name `ToolHiveApiError`; message composed as `<METHOD> <path> failed: <status> <body-snippet>`), `class ToolHiveConnectionError extends Error` (name `ToolHiveConnectionError`; carries `socketPath`, message composed as `<METHOD> <path> on unix:<socketPath> failed: <errno>`), `class ToolHiveNoServerError extends Error` (name `ToolHiveNoServerError` — thrown instead of a plain `Error('no toolhive server')` so the empty-state suppression rule matches a stable name, never a message string), and `class ToolHiveDeleteTimeoutError extends Error` (name `ToolHiveDeleteTimeoutError`; message: `workload <name> did not reach stopped within 30s — stop was already issued; verify with getWorkloadStatus before retrying delete`).
  - `types.ts` (or a sibling `contracts.ts`) also centralizes the reverse-engineered ToolHive contracts as named constants with a provenance comment on each (where and when verified: `server.json` candidate paths, `X-Toolhive-Nonce` header name, the `v1beta` base path, 202-empty-body semantics). Any thv release can silently change these; the constants are the one place to update and the comments make drift diagnosable.

- [ ] **Step 1: Write the failing test** — `types.spec.ts` asserting a runtime guard `isWorkload(v: unknown): v is Workload` (the only runtime code in shared) accepts a minimal workload object and rejects `{}`, plus compile-time usage of every type above.

- [ ] **Step 2: Run** `npm run -w packages/shared test` → expect FAIL (types.ts missing).

- [ ] **Step 3: Implement** `types.ts` (type definitions + `isWorkload` guard) and `toolhive-api.ts` (interface only).

- [ ] **Step 4: Run** `npm run -w packages/shared test && npm run typecheck` → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: shared toolhive domain types and rpc interface"`

---

### Task 3: thv binary locator

**Files:**

- Create: `packages/backend/src/thv-locator.ts`
- Test: `packages/backend/src/thv-locator.spec.ts`

**Interfaces:**

- Consumes: none (pure Node: `fs`, `os`, `child_process`)
- Produces: `findThvBinary(options?: { env?: NodeJS.ProcessEnv; storageDir?: string }): Promise<string | undefined>` — resolution order: `$HOME/.toolhive/bin/thv` (verified install location on this machine), `<storageDir>/bin/thv` (extension-managed download from Task 13), `thv` on PATH (via `which thv` spawn). Returns `undefined` when none found.

- [ ] **Step 1: Write failing tests** in `thv-locator.spec.ts`:
  - `finds thv in ~/.toolhive/bin` — temp dir as HOME, create `.toolhive/bin/thv` file, expect returned path.
  - `finds thv in extension storage dir` — storageDir with `bin/thv`.
  - `returns undefined when nothing exists` — empty temp HOME, PATH without thv.
  - `prefers ~/.toolhive/bin over storage dir` — both exist, expect HOME path.

- [ ] **Step 2: Run** `npm run -w packages/backend test` → FAIL.

- [ ] **Step 3: Implement** `findThvBinary` in `thv-locator.ts` with the exact order above; accept injected `env`/`storageDir` so tests don't touch the real HOME.

- [ ] **Step 4: Run tests** → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: locate thv binary"`

---

### Task 4: ToolHive REST client over unix socket

**Files:**

- Create: `packages/backend/src/toolhive-rest-client.ts`
- Test: `packages/backend/src/toolhive-rest-client.spec.ts`

**Interfaces:**

- Consumes: `types.ts` (`Workload`, `RegistryServer`, `CreateWorkloadRequest`)
- Produces: `class ToolHiveRestClient { constructor(socketPath: string); getHealth(): Promise<{ nonce?: string }>; getVersion(): Promise<{ version: string }>; listWorkloads(): Promise<Workload[]>; getWorkloadStatus(name: string): Promise<{ status: string }>; stopWorkload(name: string): Promise<void>; restartWorkload(name: string): Promise<void>; deleteWorkload(name: string): Promise<void>; getLogs(name: string): Promise<LogsPayload>; getProxyLogs(name: string): Promise<LogsPayload>; listRegistry(): Promise<RegistryServer[]>; createWorkload(request: CreateWorkloadRequest): Promise<{ name: string; port: number }>; }`
  - All requests use node:http with `socketPath`; base path `/api/v1beta`; **every interpolated path segment is `encodeURIComponent`-encoded** (workload names come from user input — a `/`, `?` or `..` in a name must not rewrite the request path); **every request carries a 10s timeout** (a hung socket that accepts connections but never responds rejects with `ToolHiveConnectionError` instead of leaking one pending request per 2s poll); registry list is `GET /api/v1beta/registry` (shape verified in Task 1 Step 2b); non-2xx responses reject with the shared `ToolHiveApiError` (Task 2); socket-connection failures (ECONNREFUSED/ENOENT, no listener) reject with the shared `ToolHiveConnectionError` (Task 2) so the UI can banner it (Review Focus 2). Spike-verified: workload endpoints require NO nonce header — the nonce is read-only identity verification (Task 5); do not send it on API calls.
  - `deleteWorkload` performs ONLY the `DELETE` — the stop-then-delete composition lives in Task 7's api-impl (global constraint).

- [ ] **Step 1: Write failing tests** that boot a real `http.createServer` on a temporary unix socket, record requests, and return canned JSON:
  - `listWorkloads maps the response array` — assert GET `/api/v1beta/workloads`, response `{"workloads":[{name:"slack",...}]}` → `[{name:"slack",...}]`.
  - `stopWorkload posts to the stop endpoint` — POST `/api/v1beta/workloads/slack/stop`, 202 → resolves.
  - `restartWorkload posts to the restart endpoint` — POST `/api/v1beta/workloads/slack/restart`, 202 → resolves.
  - `deleteWorkload issues DELETE` — DELETE `/api/v1beta/workloads/slack`, 202 → resolves.
  - `createWorkload posts body` — POST `/api/v1beta/workloads` with the exact JSON body `{"name":"x","image":"mcp/fetch:latest"}`.
  - `getHealth returns nonce header` — GET `/health`, header `X-Toolhive-Nonce: abc` → `{nonce: "abc"}`.
  - `non-2xx rejects with ToolHiveApiError` — 404 → rejection carrying status 404.
  - `connection failure rejects (Review Focus 2)` — client pointed at a socket with no listener rejects with `ToolHiveConnectionError` within a timeout.
  - `hung server rejects within 10s` — test server accepts the socket and never responds → rejects with `ToolHiveConnectionError` within ~10s (no leaked pending request).
  - `hostile workload name is URL-encoded` — `getLogs('a/b?c')` emits a request path with the segment percent-encoded, hitting only the logs endpoint.
  - `getLogs and getProxyLogs GET their endpoints` — assert GET `/api/v1beta/workloads/slack/logs` and `/api/v1beta/workloads/slack/proxy-logs` and mapped `LogsPayload`s.
  - `getWorkloadStatus and getVersion GET their endpoints` — assert paths and mapped `{status}` / `{version}` responses.
  - `listRegistry maps the registries response` — `{registries:[...]}` body → `RegistryServer[]` (confirm the shape against the live swagger first).

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement** `ToolHiveRestClient` (a single private `request(method, path, body?)` helper over `http.request({ socketPath, path, method })`; parse `X-Toolhive-Nonce` on `/health`).

- [ ] **Step 4: Run** → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: toolhive rest client over unix socket"`

---

### Task 5: Server discovery

**Files:**

- Create: `packages/backend/src/server-discovery.ts`
- Test: `packages/backend/src/server-discovery.spec.ts`

**Interfaces:**

- Consumes: `ToolHiveRestClient` (Task 4)
- Produces: `type DiscoveredServer = { socketPath: string; pid: number; nonce: string }; function discoverServer(options?: { stateDirs?: string[] }): Promise<DiscoveredServer | undefined>`
  - Reads `server.json` from candidate dirs (in order): `$XDG_STATE_HOME/toolhive/server`, `$HOME/Library/Application Support/ToolHive/server` (verified live on v0.79), `$HOME/Library/Application Support/toolhive/server` (current source layout), `$HOME/.local/state/toolhive/server`.
  - For each found file: parse `{url, pid, nonce}`; require pid alive (`process.kill(pid, 0)`); url must be `unix://`-prefixed → socketPath; open `ToolHiveRestClient(socketPath).getHealth()` and require the `X-Toolhive-Nonce` response nonce to equal the file's nonce (spec finding #10). First full match wins; any failure → try next candidate; none → `undefined`. Every candidate rejection emits one `console.debug` line naming the candidate path and the rejection reason (dead pid / parse error / nonce mismatch / health failure) — silent-swallow is forbidden so contract drift stays diagnosable.

- [ ] **Step 1: Write failing tests** (temp dirs, fake server.json files, real unix-socket http server):
  - `discovers a healthy server` — write server.json pointing at a live test socket returning the matching nonce header → returns `{socketPath, pid: process.pid, nonce}`.
  - `discovers nothing when pid is dead (Review Focus 1)` — server.json with pid `999999999` → `undefined`, even though a healthy socket answers.
  - `rejects nonce mismatch` — healthy socket returns different nonce → `undefined`.
  - `skips missing files` — empty state dir → `undefined`.

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: discover running toolhive server"`

---

### Task 6: Server manager — spawn, teardown, connect-only

**Files:**

- Create: `packages/backend/src/server-manager.ts`
- Modify: `packages/backend/package.json` (contributes.configuration `toolhive.connectOnly`)
- Test: `packages/backend/src/server-manager.spec.ts`

**Interfaces:**

- Consumes: `discoverServer` (Task 5), `findThvBinary` (Task 3), `ToolHiveRestClient` (Task 4)
- Produces: `class ServerManager { constructor(options: { storageDir: string; connectOnly: boolean; spawnFn?: (cmd: string, args: string[], opts: SpawnOptions) => ChildProcess; }); ensureServer(options?: { manual?: boolean }): Promise<ServerInfo>; shutdown(): Promise<void>; getClient(): ToolHiveRestClient | undefined }`
  - `ensureServer(options?)` **always resolves** to a `ServerInfo` (`mode:'none'` when no server is available — never null). Flow: `discoverServer()` → healthy: adopt (`mode: 'discovered'`, never kill — **except**: a discovered server whose `socketPath` equals the extension's own storageDir socket is treated as OWNED, safe to reclaim — a force-quit of Podman Desktop orphans exactly that server, and nothing else spawns on that path). None: if `connectOnly` and NOT `options?.manual` → `mode:'none'` (Review Focus 5). Else `findThvBinary()` → none → `mode:'none'` with `lastError: 'thv binary not found'`, `noBinary: true`, `reason: 'no-binary'`. **Before spawning: if the storageDir socket file exists but nothing answers health on it, unlink it** (a stale socket file from a dead orphan would make `thv serve` fail to bind — surfaced as undifferentiated `spawn-failed`). Spawn `thv serve --socket=<storageDir>/toolhive.sock` with `env: { ...process.env, TOOLHIVE_SKIP_DESKTOP_CHECK: 'true' }` and `stdio: ['ignore','ignore','pipe']` (capture stderr for diagnosis); poll `getHealth()` every 500ms up to 15s; set `ownedPid`; `mode: 'spawned'`. Spawn failures — child exits non-zero (e.g. single-instance lock held by an undiscoverable server) or health timeout — retry `discoverServer()` ONCE before resolving `mode:'none'` (a concurrently-started ToolHive.app may have won the lock race; its server is then discoverable and adoptable), with `reason: 'lock-race' | 'spawn-failed' | 'spawn-timeout'` and `lastError` composed as `thv serve exited <code>: <last ~1KB of stderr>` — never a bare cause string. `options?.manual: true` is the explicit user-consent path used by the connect-only "Start server" button: it spawns even when `connectOnly` is on. Concurrent `ensureServer` calls are deduped: an in-flight call shares its result with later callers instead of spawning twice. **Failed results are NEVER cached** — every call re-attempts; only in-flight calls dedupe (otherwise the Retry recovery loop would be dead on arrival).
  - `shutdown()` kills the child ONLY if `ownedPid` is set and still alive (SIGTERM, 2s, then SIGKILL — mirror ToolHive.app's own sequence).
  - Version floor check: after health, `getVersion()`; compare **numerically per segment** (tolerate leading `v` — never lexical string compare, which misjudges `v0.100.0` vs `v0.79.0`); if `< 0.79.0` keep working but expose `thvVersion` so Settings warns (global constraint).
  - After Step 4 passes, run an informal real-binary spawn check when no other ToolHive server is running (quit ToolHive.app first): spawn `thv serve --socket=/tmp/thv-ext-check.sock` by hand, confirm `server.json` updates, then run `discoverServer()` (or the extension's discovery code path) to confirm it returns the server — this is the read-back check Task 14 relies on — and kill it. This de-risks the highest-risk path early; the full clean-state checklist stays in Task 14.

- [ ] **Step 1: Write failing tests** using a fake `thv` script (a Node script that starts an http server on the given `--socket` path and prints nothing; used as the spawn target):
  - `adopts a discovered server without spawning` — pre-seed discovery to find a live socket → `mode: 'discovered'`, spawnFn never called.
  - `spawns a server when none is discovered` — discovery returns undefined, connectOnly false → spawnFn called with `['serve', '--socket', <storageDir>/toolhive.sock]`; fake thv becomes healthy → `mode: 'spawned'`.
  - `returns mode none in connect-only mode (Review Focus 5)` — discovery undefined, connectOnly true → `{mode:'none'}`, no spawn.
  - `returns mode none when no binary found` — no thv anywhere → `{mode:'none', lastError:'thv binary not found', noBinary: true, reason:'no-binary'}`.
  - `manual start spawns even when connectOnly is true` — discovery undefined, connectOnly true, `ensureServer({manual:true})` → spawnFn called, fake becomes healthy → `mode:'spawned'`.
  - `spawn failure sets lastError` — fake thv exits non-zero immediately (writing a marker line to stderr) → `{mode:'none'}` with `lastError` containing both the exit code and the stderr marker, and `reason` set.
  - `spawn failure retries discovery once` — fake thv exits non-zero but a discoverable server appears (pre-seed discovery to return it on the second call) → adopts it, `mode:'discovered'`.
  - `warns on version below floor` — fake reports `v0.70.0` → `ServerInfo.thvVersion === 'v0.70.0'` and `versionBelowFloor === true` so Settings can warn. Also: `v0.100.0` is NOT below floor and `v0.78.1` IS (numeric per-segment compare, not lexical).
  - `manual start retries after a previous spawn failure` — first `ensureServer({manual:true})` fails (fake exits non-zero, mode:'none'); second call re-attempts and succeeds (failures never cached).
  - `concurrent ensureServer calls share one spawn` — two `ensureServer()` calls in flight → spawnFn called once, both resolve to the same server.
  - `stale storage socket is unlinked before spawn` — storageDir socket file exists, nothing answers health on it → file unlinked, spawn proceeds and succeeds.
  - `orphaned own server is reclaimed as owned` — discovery finds a healthy server on the storageDir socket (left by a force-quit) → `mode:'spawned'`-equivalent ownership; shutdown kills it.
  - `shutdown kills only an owned server` — after spawn, `shutdown()` kills the fake (assert its process exits); after adopt, `shutdown()` does NOT kill (discovered process still alive).
  - `shutdown on discovered server leaves it running` — adopt → shutdown → the discovered fake server still answers health.

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (plus the `contributes.configuration` block for `toolhive.connectOnly` with default `false` and settings-UI description: "Only connect to an already-running ToolHive server. When off, the extension starts one automatically if none is found. Changes take effect after the extension is reloaded."). **Step 4: Run** → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: server manager with spawn, adopt, and connect-only mode"`

---

### Task 7: RPC implementation

**Files:**

- Create: `packages/backend/src/api-impl.ts`
- Test: `packages/backend/src/api-impl.spec.ts`

**Interfaces:**

- Consumes: `ToolHiveApi` (Task 2), `ServerManager` (Task 6), `ToolHiveRestClient` (Task 4)
- Produces:
  - `class ToolHiveApiImpl implements ToolHiveApi` — constructor takes `{ manager: ServerManager }`. **Every method is short-lived (≤10s — the template MessageProxy's hard RPC timeout): no method polls or waits internally.** `deleteWorkload` issues stop and resolves `{stopIssued: true}` immediately — it does NOT wait for stopped and does NOT issue the DELETE; the FRONTEND drives the wait: poll `getWorkloadStatus` every 2s up to 30s; on `stopped` → call the raw delete (expose `finalizeDelete(name)` on the API for this, or reuse `stopWorkload`+delete via a small `deleteNow(name)` method — pick one at implementation, keep it short-lived); on 30s timeout surface the typed `ToolHiveDeleteTimeoutError` guidance inline on the row ("stop already issued; verify status before retrying delete") — never auto-DELETE a possibly-running workload, which the API would silently re-create. In `deleteWorkload`, proceed straight to DELETE (skip the stop call) ONLY when a pre-check `getWorkloadStatus` returns `stopped` — match by status, not by a stop-on-stopped error signature; all stop failures surface to the frontend as typed errors. `startWorkload(name)` delegates to `client.restartWorkload(name)` (global constraint: start = restart). `searchRegistry(query)` filters `listRegistry()` client-side by case-insensitive substring match on name and description — no server-side search endpoint is used (the full registry crosses the RPC bridge per debounced keystroke; acceptable at v1 scale). `startServer()` calls `manager.ensureServer({ manual: true })` **without waiting for health** — it returns `{starting: true}` as soon as the spawn is launched (or the adopted server is confirmed); the frontend polls `getServerInfo` (every 1s while `mode` is transitioning) for the outcome. `getServerInfo()` returns `{ mode, socketPath, thvVersion, versionBelowFloor, pid, lastError, noBinary, reason }`. All other methods delegate 1:1 to the client; when no client (no server) they reject with the shared typed `ToolHiveNoServerError` (Task 2 — the UI's empty-state suppression matches `err.name`, never a message string) — exempt methods that need no server: `getServerInfo`, `startServer`, `getConfiguration`, `updateConfiguration`, `installThv` (the last three added in Tasks 12–13). All rejections use the serializable error envelope (Task 2).
  - No backend poller: the webview refreshes by calling `getWorkloads` on a 2s interval while its route is mounted (Task 9); nothing subscribes to backend-pushed workload events in v1.

- [ ] **Step 1: Write failing tests:**
  - `api-impl lists workloads through the client` — mock client returns two workloads → `getWorkloads()` resolves them.
  - `api-impl surfaces connection error (Review Focus 2)` — mock client rejects → `getWorkloads()` rejects with the error envelope (Task 2) carrying the right name.
  - `deleteWorkload issues stop and returns immediately` — mock client records `stopWorkload('x')` called; resolves `{stopIssued:true}` without waiting; DELETE never called by the backend method.
  - `deleteWorkload skips stop when already stopped` — pre-check status returns `stopped` → stop never called, DELETE issued, resolves.
  - `startWorkload delegates to restartWorkload` — mock client → `startWorkload('x')` triggers `restartWorkload('x')`.
  - `searchRegistry filters client-side` — mock `listRegistry` returns 3 entries, query matches one by name, another by description substring → both returned, third excluded.
  - `startServer calls ensureServer with manual true and returns fast` — mock manager records the options → `startServer()` triggers `ensureServer({manual: true})` and resolves `{starting:true}` without awaiting health (a slow stub proves it returns <10s).
  - `getServerInfo reports none without a server` — manager with no server → `{ mode: 'none' }`.
  - `error envelope round-trips through the real MessageProxy` — extend the template's `MessageProxy.spec.ts`: backend instance rejects `ToolHiveConnectionError` → frontend proxy rejects with a hydrated `ToolHiveConnectionError` whose `name` and `message` survive.

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: rpc implementation with stop-then-delete"`

---

### Task 8: Extension wiring — activate/deactivate, panel, commands

**Files:**

- Modify: `packages/backend/src/extension.ts`, `packages/backend/package.json` (contributes.commands)
- Test: `packages/backend/src/extension.spec.ts`

**Interfaces:**

- Consumes: `ServerManager`, `ToolHiveApiImpl`, `RpcExtension` (template), `__mocks__/@podman-desktop/api.ts` (template, extended for `window.createWebviewPanel`)
- Produces: `activate(ctx: ExtensionContext)` / `deactivate()`:
  - activate: **create the webview panel FIRST**, then run server discovery/spawn — `createWebviewPanel('toolhive', 'ToolHive', { localResourceRoots: [media] })`, reuse the template's index.html script/css rewrite verbatim, `new RpcExtension(panel.webview).registerInstance(ToolHiveApiImpl, impl)`, and only then `ensureServer()` (never gated: the dashboard renders immediately; its loading state, `mode:'none'` empty state, and suppressed-poll rules cover the interim spawn window). Read `toolhive.connectOnly` from `extensionApi.configuration.getConfiguration('toolhive').get('connectOnly')`; build ServerManager with `ctx.storagePath`; when the returned `ServerInfo` carries `lastError` (spawn/binary failure — plain `mode:'none'` without `lastError` is a legitimate connect-only state and must NOT notify), call `extensionApi.window.showNotification` with severity error.
  - deactivate: `manager.shutdown()`.

- [ ] **Step 1: Write failing tests** (vitest with the `__mocks__` module):
  - `activate creates panel and registers rpc instance` — assert `createWebviewPanel` called with `('toolhive', 'ToolHive', …)` and `panel.webview.html` set to a string containing `<script`.
  - `activate creates panel before awaiting server` — `createWebviewPanel` is invoked before `ensureServer` resolves (panel never gated on server availability; a slow stub proves ordering).
  - `activate works when no server is available` — ServerManager stub resolving `{mode:'none'}` without `lastError` → activate resolves, NO notification posted.
  - `activate posts notification on manager error` — stub resolving `{mode:'none', lastError:'thv binary not found'}` → notification posted once.
  - `deactivate shuts down manager` — assert `manager.shutdown()` called.

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (extract a `createDashboard(ctx)` helper so tests don't need real fs). **Step 4: Run** → PASS. Also `npm run build` → success.

- [ ] **Step 4b: Early install smoke (optional but recommended)** — build and install NOW rather than waiting for Task 14: `podman build -t localhost/toolhive-podman-desktop-extension:dev .` then `podman desktop extension install localhost/toolhive-podman-desktop-extension:dev`. Open the ToolHive panel and confirm it activates (template shell UI is fine at this point). This proves the riskiest wiring — panel creation, RPC registration, media path — at T+8 tasks instead of T+14.

- [ ] **Step 5: Commit** — `git commit -m "feat: extension activation wiring"`

---

### Task 9: Frontend shell + Workloads screen

**Files:**

- Create: `packages/frontend/src/api/client.ts` (RPC proxy + error-envelope hydration into the shared typed classes), `packages/frontend/src/routes/Workloads.svelte`, `packages/frontend/src/lib/StatusBadge.svelte`, `packages/frontend/src/lib/ErrorBanner.svelte`
- Modify: `packages/frontend/src/App.svelte` (tinro routes), delete template `HelloWorld.svelte`
- Test: `packages/frontend/src/routes/Workloads.spec.ts`, `packages/frontend/src/lib/StatusBadge.spec.ts`, `packages/frontend/src/lib/ErrorBanner.spec.ts`

**Interfaces:**

- Consumes: `ToolHiveApi` proxy via `rpcBrowser.getProxy<ToolHiveApi>()` (template `RpcBrowser`); tinro `Route`
- Produces: `toolhiveClient: ToolHiveApi` export from `client.ts`; **app shell**: a persistent nav rendered above the route outlet in `App.svelte` — Workloads / Registry / Settings, in that order, with active-route highlighting (current item visually distinct); WorkloadDetail renders a back affordance to `/`; `StatusBadge { status: string }` component (green `running`, grey `stopped`, amber `starting`/pending — Review Focus 3; any other status e.g. `error`/`unknown` renders the raw status text in a grey badge); **`ErrorBanner`** shared component (typed-error banner with Retry, reused by Registry/Logs/Run screens too); Workloads table with columns name/status/package/url/group (bound to `Workload.package` — the ToolHive API has no `image` field) and row actions Stop (`stopWorkload`), Start (`startWorkload`), Delete (two-step inline confirmation: the Delete action swaps to a `[Delete] [Cancel]` button row; confirming calls `deleteWorkload`, cancelling restores the row; a failed action surfaces a transient inline error on the row). **Inline-state preservation rule:** the two-step confirmation and transient row errors are keyed by workload name and SURVIVE poll re-renders — polling updates row data only, never resets interaction state. Screen-state precedence: when `getServerInfo().mode === 'none'`, the empty state (with "Start server") replaces the table and no-server rejections from the 2s poll are suppressed (matched via `err.name === 'ToolHiveNoServerError'`); a second empty state — server healthy, zero workloads — shows friendly copy ("No MCP servers running yet") plus a "Browse registry" CTA navigating to `/registry`; the error banner (with Retry) renders in place of the table only for typed errors (matched via the hydrated `err.name === 'ToolHiveConnectionError' | 'ToolHiveApiError'` — the classes live in `packages/shared`, hydrated in `client.ts` per Task 2); **delete/action failures are ROW-LEVEL transient errors, never the table-replacing banner — the banner is for poll/connection failures only**; **while the connection-error banner is showing, the 2s poll pauses** (no unbounded retries against a dead socket; clicking Retry re-runs the recovery path and re-enables polling on success); the banner's Retry shows a pending state (button disabled while the recovery is in flight — concurrent clicks are ignored; backend dedupes per Task 6) and calls `startServer()` — which returns `{starting:true}` immediately (Task 7 short-lived contract) — then polls `getServerInfo` every 1s until the mode leaves `none`/transition (with its own 20s bound), refreshing `getWorkloads` on success; a successful recovery transitions the dashboard from the empty state or banner to the table. **The delete flow is frontend-driven (Task 7):** confirm → `deleteWorkload(name)` resolves `{stopIssued:true}` → row shows a pending state while the component polls `getWorkloadStatus` every 2s up to 30s → on `stopped` call the finalize delete → on timeout show the row-level `ToolHiveDeleteTimeoutError` guidance. When `getServerInfo().versionBelowFloor` is true, render a dismissible once-per-session warning banner at the top of the dashboard. The workload row's name links to `/workloads/:name`. While the FIRST `getWorkloads` is pending, render the table with a subtle loading indicator (not the empty state). **Keyed inline state for rows that vanish from a poll is dropped** (a workload deleted externally mid-confirmation leaves no orphaned state). Build with `@podman-desktop/ui-svelte` primitives (its button and badge components) where they fit; do not force-fit exotic components.

- [ ] **Step 1: Write failing component tests** (vitest + @testing-library/svelte, `vi.mock('.../client')`):
  - `renders workloads from api` — mocked `getWorkloads` returns two → two rows with names.
  - `renders starting status as pending badge (Review Focus 3)` — status `starting` → badge element with pending styling class.
  - `renders unknown status as grey badge with raw text` — status `error` → grey badge containing the text `error`.
  - `stop button calls stopWorkload` — click → mock called with row name.
  - `delete asks for confirmation` — click delete → confirm dialog appears; confirm → `deleteWorkload` called.
  - `shows empty state with start button when no server (Review Focus 5)` — `getServerInfo` returns `{mode:'none'}` → "Start server" button rendered; click → `startServer` called.
  - `renders error banner when getWorkloads rejects` — mock rejects with a hydrated `ToolHiveConnectionError` → banner with Retry button rendered; polling pauses while the banner shows; clicking Retry calls `startServer` (which resolves `{starting:true}` fast), then polls `getServerInfo` to completion; on resolution the table re-renders and polling resumes.
  - `suppresses no-server poll rejections in empty state` — `getServerInfo` returns `{mode:'none'}` while `getWorkloads` rejects with typed `ToolHiveNoServerError` → empty state stays, no banner (matched on `err.name`).
  - `renders zero-workloads empty state with registry CTA` — server healthy, `getWorkloads` returns `[]` → empty state with "Browse registry" button; click navigates to `/registry`.
  - `renders nav shell with active route` — nav shows Workloads/Registry/Settings; active route item is marked (class/attribute).
  - `confirmation survives poll re-render` — open delete confirmation on a row, fire a poll cycle returning changed data → confirmation still open on the same row.
  - `retry button disabled while startServer pending` — click Retry → button disabled with pending indicator until `startServer` resolves.
  - `renders version warning banner when versionBelowFloor` — `getServerInfo` returns `{versionBelowFloor: true}` → dismissible banner rendered; dismissing hides it for the session.
  - `delete flow is frontend-driven` — confirm delete → `deleteWorkload` resolves `{stopIssued:true}` fast → row pending → status poll returns `stopped` → finalize delete called → row removed. Timeout path: poll stays `running` past 30s → row shows the delete-timeout guidance; no banner.
  - `failed stop surfaces transient row error` — `stopWorkload` rejects → row shows a transient inline error; table stays.
  - `keyed state dropped for vanished rows` — confirmation open on a row, poll returns data without that row → no orphaned confirmation state.
  - `ErrorBanner renders typed error with retry` — component test: given a hydrated `ToolHiveConnectionError` + retry handler → banner shows the message and Retry; pending state disables the button.

- [ ] **Step 2: Run** `npm run -w packages/frontend test` → FAIL. **Step 3: Implement** (first add `@podman-desktop/ui-svelte` and `tailwindcss` to the frontend package and wire Tailwind v4 concretely: the `@tailwindcss/vite` plugin in `packages/frontend/vite.config.js` and `@import 'tailwindcss';` at the top of `src/app.css` — Tailwind v4 auto-detects content, so no `tailwind.config.js` is needed — the design's Podman-native styling depends on them; then poll via `setInterval` calling `getWorkloads` every 2s while the route is mounted — this is the only workload refresh mechanism in v1). **Step 4: Run** → PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat: workloads dashboard"`

---

### Task 10: Workload detail + logs screen

**Files:**

- Create: `packages/frontend/src/routes/WorkloadDetail.svelte`, `packages/frontend/src/lib/LogViewer.svelte`
- Modify: `packages/frontend/src/App.svelte` (register the `/workloads/:name` route)
- Test: `packages/frontend/src/routes/WorkloadDetail.spec.ts`

**Interfaces:**

- Consumes: `toolhiveClient` (`getWorkloads` — find-by-name for the workload's `url` and metadata — plus `getWorkloadStatus`, `getLogs`, `getProxyLogs`, `restartWorkload`), `StatusBadge`, tinro route param `/workloads/:name`
- Produces: detail view with a back affordance to `/`, status card, URL with a copy-to-clipboard button (clipboard write via `navigator.clipboard` **with a graceful fallback** — webview clipboard-permission is not guaranteed; fall back to a select-and-copy affordance, never a silent no-op; transient "Copied" state), Restart button, tabbed `LogViewer { logs: string }` (workload logs / proxy logs tabs, refresh button, auto-scroll to bottom on update). Log fetch failures render the shared `ErrorBanner` (Retry re-fetches); empty logs render "No logs yet" placeholder copy. The detail screen refreshes on demand via its Refresh button rather than polling — intentional, unlike the dashboard's 2s poll.

- [ ] **Step 1: Write failing tests:**
  - `loads and renders logs for a workload` — mock `getLogs('slack')` → `<pre>` contains returned text.
  - `switches to proxy logs tab` — click tab → `getProxyLogs` called and its content rendered.
  - `restart button calls restartWorkload` — click → mock called with `:name`.
  - `copy button copies the workload URL` — click → `navigator.clipboard` write called with the URL; transient "Copied" state rendered.
  - `renders back affordance to workloads` — back control navigates to `/`.
  - `renders empty-logs placeholder` — `getLogs` returns empty logs → "No logs yet" copy rendered.
  - `renders error banner when log fetch fails` — `getLogs` rejects with `ToolHiveConnectionError` → shared `ErrorBanner` rendered; Retry re-fetches.

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS. **Step 5: Commit** — `git commit -m "feat: workload detail and log viewer"`

---

### Task 11: Registry browser + Run form

**Files:**

- Create: `packages/frontend/src/routes/Registry.svelte`, `packages/frontend/src/lib/RunForm.svelte`
- Modify: `packages/frontend/src/App.svelte` (register the `/registry` and `/run` routes)
- Test: `packages/frontend/src/lib/RunForm.spec.ts`

**Interfaces:**

- Consumes: `toolhiveClient` (`listRegistry`, `searchRegistry`, `createWorkload`), `CreateWorkloadRequest` type
- Produces: Registry list with search box (debounced `searchRegistry`); zero search results render `No matches for "<query>"` placeholder copy; registry load failures render the shared `ErrorBanner`; each entry's "Run" navigates to `/run?image=<image>&name=<name>`; `RunForm` fields: name (required), image (required, prefilled), group, env var key/value rows (add/remove), optional proxy_port; submit → `createWorkload` (submit button disabled with pending state while in flight — no double submit) → on success navigate to `/` (workloads); on rejection show inline error (Review Focus 4): connection errors (`ToolHiveConnectionError`/`ToolHiveNoServerError`) show "server unavailable — Retry" with a retry affordance; API 4xx shows the field-level error inline, **rendered sanitized and truncated to ~300 characters** (never echo the raw body verbatim — server error bodies may contain request echoes with env var values). The search box debounces at 300ms.

- [ ] **Step 1: Write failing tests:**
  - `submits createWorkload with form values` — fill name `test`, image prefilled `mcp/fetch:latest`, add env var `FOO=bar` → mock called with `{name:'test', image:'mcp/fetch:latest', env_vars:{FOO:'bar'}}`.
  - `shows error when create rejects (Review Focus 4)` — mock rejects with `Error('name already exists')` → error text visible, form still filled.
  - `submit disabled while pending` — click submit → button disabled until `createWorkload` resolves; a second click while pending does not call again.
  - `distinguishes connection errors from 4xx` — mock rejects with `ToolHiveConnectionError` → "server unavailable — Retry" message with retry affordance rendered, not a field-level error.

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS. **Step 5: Commit** — `git commit -m "feat: registry browser and run form"`

---

### Task 12: Settings screen

**Files:**

- Create: `packages/frontend/src/routes/Settings.svelte`
- Modify: `packages/frontend/src/App.svelte` (register the `/settings` route)
- Test: `packages/frontend/src/routes/Settings.spec.ts`

**Interfaces:**

- Consumes: `toolhiveClient` (`getServerInfo`), podman desktop configuration via rpc api extension (add `getConfiguration(section: string): Promise<Record<string, unknown>>` + `updateConfiguration(section: string, values: Record<string, unknown>): Promise<void>` to `ToolHiveApi` — backend delegates to `extensionApi.configuration`)
- Produces: Settings view showing server mode (discovered/spawned/none with distinct badge), socket path, thv version with `⚠ below v0.79.0` warning when `versionBelowFloor` is true, connect-only toggle (writes `toolhive.connectOnly`; the change takes effect on the next extension activation — Podman Desktop reload — it is not hot-reloaded, and the toggle renders helper text saying exactly that: "Takes effect after reloading the extension / restarting Podman Desktop"), and — when mode is `none` — the "Start server" button (delegates to `startServer`). The "Download thv…" hint is added in Task 13 once the installer RPC exists.

- [ ] **Step 1: Write failing tests:** `renders discovered server info`; `renders version warning when versionBelowFloor is true`; `toggle updates configuration via api`; `shows start button when no server`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (add the two config methods to `ToolHiveApi` + `ToolHiveApiImpl`). **Step 4: Run** → PASS (backend + frontend + typecheck).
- [ ] **Step 5: Commit** — `git commit -m "feat: settings screen with connect-only toggle"`

---

### Task 13: thv download installer (Kind pattern)

**Files:**

- Create: `packages/backend/src/thv-installer.ts`
- Modify: `packages/shared/src/toolhive-api.ts` + `packages/backend/src/api-impl.ts` (add `installThv(): Promise<{ started: true }>` — a short-lived KICK-OFF (the template's 10s RPC timeout cannot carry a multi-MB download); `ServerInfo` gains `installState?: 'downloading' | 'verifying' | 'done' | 'failed' | undefined` and `installError?: string`, both exempt from the no-server rejection rule), `packages/frontend/src/routes/Settings.svelte` (add the "Download thv…" hint button shown when `getServerInfo()` reports `noBinary: true` — never by matching `lastError` text; clicking calls `installThv()` then polls `getServerInfo` every 1s while `installState` is `downloading`/`verifying`, rendering the state; on `done` re-run `getServerInfo` and offer the Start button; on `failed` show `installError`)
- Test: `packages/backend/src/thv-installer.spec.ts`; extend `packages/backend/src/api-impl.spec.ts` and `packages/frontend/src/routes/Settings.spec.ts`

**Interfaces:**

- Consumes: GitHub releases API for `stacklok/toolhive` (asset naming pattern verified at implementation time — goreleaser default is `thv_<os>_<arch>`; check against an actual release before coding)
- Produces: `class ThvInstaller { constructor(options?: { fetchImpl?: typeof fetch; storageDir: string }); install(): Promise<string> }` — resolves the **latest release ≥ v0.79.0** (no version picker; listVersions dropped as YAGNI), maps `process.platform`/`process.arch` to the release asset (darwin→darwin, arm64→arm64, x64→amd64), downloads to `<storageDir>/bin/.thv.download.tmp`, **verifies the asset against the release's checksums file** (goreleaser publishes `checksums.txt`; on mismatch or download failure, delete the temp file and reject with `download of <asset-url> failed: expected <sha>, got <sha>`), then **atomically renames** to `<storageDir>/bin/thv` (`.exe` on win32) and `chmod 0o755`; a failed install never leaves a findable partial binary at the locator's `<storageDir>/bin/thv` slot. Returns the path. `installThv()` on `ToolHiveApi`/`ToolHiveApiImpl` delegates to it (exempt from the no-server rejection rule).

- [ ] **Step 1: Write failing tests** with injected `fetchImpl` returning canned release JSON + a tarball/zip stream (start with the documented goreleaser shape; adjust to the real asset layout the first run against live GitHub reveals):
  - `installs latest eligible release` — fetch mock returns releases `v0.79.1`, `v0.79.0`, `v0.70.0` → picks `v0.79.1`; fetched URL contains `darwin` and `arm64`; file written to `<storageDir>/bin/thv` with mode 755.
  - `rejects on checksum mismatch` — mock checksums file disagrees with the downloaded bytes → rejects, no file written.
  - `rejects when no release meets the floor` — only `v0.70.0` available → rejects with a clear error.
  - `api-impl installThv kicks off and returns fast` — mock installer (slow) → `installThv()` resolves `{started:true}` immediately without awaiting completion; a background promise drives `installState`.
  - `installState transitions surface via getServerInfo` — installer mock flips `downloading` → `verifying` → `done` → `getServerInfo` reflects each; `failed` sets `installError`.
  - `settings shows download hint when no binary` — `getServerInfo()` returns `{mode:'none', noBinary: true}` → "Download thv…" button rendered; click → `installThv` called, state rendered from polling `getServerInfo`; `noBinary: false` → button hidden.

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS (backend + frontend + typecheck). **Step 5: Commit** — `git commit -m "feat: download and install thv binary"`

---

### Task 14: Packaging, install, and the deferred spawn smoke test

**Files:**

- Modify: `Containerfile` (labels already set in Task 1)

**Interfaces:**

- Consumes: everything
- Produces: installable OCI image + a verified spawn path on a machine with no other ToolHive server running.

- [ ] **Step 1: Confirm the full test suite passes** (`npm test` + `npm run typecheck`) → commit if anything is uncommitted.

- [ ] **Step 1b: Optional live integration suite** — add `packages/backend/src/live-integration.spec.ts`, gated: runs only when `THV_INTEGRATION=1` AND a real `thv` binary is present (skip cleanly otherwise). Covers the two highest-risk paths unit mocks cannot: spawn `thv serve --socket=<temp>` (quit ToolHive.app first), verify health + server.json write-back + `discoverServer()` adoption, then teardown. This converts the Task 6 informal check into a repeatable check.

- [ ] **Step 2: Build the image**

Run: `podman build -t localhost/toolhive-podman-desktop-extension:dev .`
Expected: build succeeds (template's two-stage Containerfile).

- [ ] **Step 3: Install into Podman Desktop**

Run: `podman desktop extension install localhost/toolhive-podman-desktop-extension:dev` (Podman Desktop must be running).
Expected: "ToolHive" appears in the dashboard/extensions list.

- [ ] **Step 4: The deferred spawn smoke test (spec: "first implementation step" — run it here where a clean state is achievable)**

Precondition: **quit the ToolHive.app first** (it holds the single-instance lock), and stop any manually started `thv serve`. Then open the ToolHive panel in Podman Desktop and verify against the checklist:

1. With no server running and connect-only off → extension spawns one; workloads (slack, google-workspace, atlassian) render with running status.
2. "Start new" → run `mcp/fetch:latest` via the Run form → appears as running; `podman ps` shows the three containers (`<name>`, `<name>-egress`, `<name>-dns`).
3. Stop it from the UI → `thv list` (CLI) shows it stopped; delete it → containers gone.
4. Restart Podman Desktop → after the restart **exactly one** ToolHive server exists (deactivate killed the extension's owned server; on relaunch discovery finds either nothing and the extension re-spawns cleanly, or a healthy server it can adopt — never two simultaneously). Discovery read-back of a still-running server is covered by the Task 6 informal spawn check using a discovered (not owned) server.
5. Quit Podman Desktop → the spawned server process is gone (`pgrep -f "thv serve"` empty).
6. Relaunch ToolHive.app → it starts its own server cleanly (extension no longer holds the lock).

- [ ] **Step 5: Commit any fixes** found by the smoke test — `git commit -m "fix: packaging and spawn-path corrections from smoke test"`

- [ ] **Step 6: README quickstart** — rewrite `README.md` with the copy-paste quickstart (all facts exist by now): prerequisites (Podman Desktop, thv ≥ v0.79.0 **or** rely on the built-in downloader, a running container runtime), the two-command install (`podman build -t localhost/toolhive-podman-desktop-extension:dev .` + `podman desktop extension install localhost/toolhive-podman-desktop-extension:dev`), what you should see first (panel with workloads or the empty state), the `toolhive.connectOnly` configuration key with its reload caveat, the `TOOLHIVE_PODMAN_SOCKET` escape hatch (passed through to thv when auto-detection fails), and the `THV_INTEGRATION=1` test flag. Commit — `git commit -m "docs: readme quickstart"`.

---

## Notes for the implementer

- Responsive/a11y baseline (applies to all frontend tasks): the panel fills the available webview width; the Workloads table scrolls horizontally inside its own region when the panel is narrow (no column squashing). All row actions and nav items are real `<button>`s (Tab-focusable, Enter/Space activate); focus moves to the screen heading on route change; `StatusBadge` carries `aria-label` with the raw status text; contrast inherits the Podman Desktop theme via `@podman-desktop/ui-svelte` tokens.

- The live reference server while developing: read `server.json` from `~/Library/Application Support/ToolHive/server/server.json`; every REST call in Task 4 can be cross-checked with `curl --unix-socket <socket> http://localhost/api/v1beta/...`.
- All REST endpoints return **202 with empty body** for stop/restart/delete — treat empty 2xx as success.
- Do not let the extension touch workload containers via `containerEngine` — ToolHive owns their lifecycle (spec constraint).
- The template's `media/` copy step in the Containerfile expects the frontend build output at `packages/backend/media` — the template's vite config already wires this; do not reorganize it.

<!-- autoplan-accepted:ceo -->

- Task 7 produces `ToolHiveApiImpl` only; the backend `WorkloadPoller` class, its tests, its start/stop wiring in Task 8, and the Task 9 double-polling note are removed (P3 fewer moving parts: the webview's 2s `getWorkloads` interval is the only refresh mechanism in v1). Verification: Tasks 7/8 test lists as amended above.
- Task 10 includes a copy-to-clipboard button for the workload URL with a transient "Copied" state, plus the `copy button copies the workload URL` component test (P1 fidelity to the approved mockups).
- Deferred to TODOS.md: workload env-var edit UI (`POST /workloads/{name}/edit`) — real gap, not blocking v1.
- Declined (user constraint "Only MCP needed"): secrets management screen; client registration UI.
- Deferred item 3 (env-var edit) must not block the v1 ship path.
- `ensureServer` accepts `{ manual?: boolean }`; manual start spawns even when connectOnly is on (Task 6 test `manual start spawns even when connectOnly is true`); activation notifies only when `ServerInfo.lastError` is set — plain `mode:'none'` is a legitimate connect-only state (Task 8 tests updated).
- `startWorkload` delegates to `restartWorkload` (start = restart constraint) and `searchRegistry` filters `listRegistry` client-side by name/description substring; both tested in Task 7.
- `deleteWorkload` rejects with a typed timeout error when the workload never reaches `stopped` within 30s; never auto-DELETEs a possibly-running workload (Task 7 test with mock clock).
- Task 4 defines `ToolHiveConnectionError` for socket failures; the Workloads screen renders an error banner with Retry when `getWorkloads` rejects (Task 9 test `renders error banner when getWorkloads rejects`).
- `ServerInfo` gains `lastError?: string` and `versionBelowFloor?: boolean`; Task 6 adds spawn-exit-nonzero and version-floor tests; Task 12 (Settings) adds the `renders version warning when versionBelowFloor is true` test.
- The Workloads table binds its Package column to `Workload.package` (the API has no `image` field); `StatusBadge` renders unknown statuses as a grey badge with the raw status text; Delete uses a two-step inline `[Delete] [Cancel]` confirmation (Task 9).
- Tailwind wiring is concrete: `@tailwindcss/vite` plugin in `packages/frontend/vite.config.js` and `@import 'tailwindcss';` at the top of `src/app.css` (Task 9; Tailwind v4 idiom, no `tailwind.config.js`; no external "AI Lab config" reference).
- Task 13 owns the whole thv-download path end-to-end: `ThvInstaller.install()` resolves the latest release ≥ v0.79.0 (`listVersions` dropped as YAGNI), the `installThv()` RPC (exempt from the no-server rejection rule) with its delegation test, and the Settings "Download thv…" hint + test; Task 12 no longer forward-references Task 13 and Task 14 no longer wires `installThv`.
- Task 6 gains an informal real-binary spawn check after its tests pass (de-risks the single-instance-lock path early); the full clean-state checklist remains in Task 14.
- Task 1 commits `TODOS.md` (deferred env-var edit item) and `docs/` alongside the scaffold.
- The connect-only toggle is activation-scoped: it takes effect on the next extension reload, not hot (documented in Task 12).
- Task 4 adds client-level tests for logs, proxy-logs, status, version, and registry mapping.
- `startServer` is exempt from the no-server rejection rule and pinned by the Task 7 test `startServer calls ensureServer with manual true`.
- Task 14 checklist item 4 reworded: after a Podman Desktop restart exactly one ToolHive server exists (never two); server.json read-back is verified separately via the Task 6 informal spawn check using a discovered (not owned) server.
- Screen-state precedence pinned in Task 9: when `getServerInfo().mode === 'none'` the empty state replaces the table and plain no-server poll rejections are suppressed; the error banner renders only for typed errors; a successful `startServer` triggers a `getServerInfo` + `getWorkloads` refresh.
- Test environments: vitest with Node env for backend/shared, jsdom (or happy-dom) for frontend component tests.
- Tailwind wiring corrected to the v4 idiom: `@tailwindcss/vite` plugin + `@import 'tailwindcss';` — no `tailwind.config.js` (v4 auto-detects content).
- `deleteWorkload` proceeds to DELETE when stop returns non-2xx because the workload is already stopped (verify stop-on-stopped against the live v0.79 server); failed row actions surface a transient inline error (Task 9).
- StatusBadge unknown-status fallback is tested (`renders unknown status as grey badge with raw text`).
- ThvInstaller verifies the downloaded asset against the release checksums file before chmod; `rejects on checksum mismatch` test added.
- Round-3 (cap) amendments, verified as applied edits, not reviewer verdicts: the two typed error classes (`ToolHiveApiError`, `ToolHiveConnectionError`) live in `packages/shared` and the frontend matches on serialized `err.name` (instanceof does not cross the RPC boundary); Tasks 10/11/12 each register their routes in `App.svelte` and Task 9's row name links to `/workloads/:name`; Task 10 consumes `getWorkloads` (find-by-name) as the URL source; Task 6's informal spawn check also runs `discoverServer()` for read-back; the stop-on-stopped proceed-to-DELETE rule is pinned to a tolerant behavior-class match (status class + body signal, never exact body); Task 9 adds the `suppresses plain no-server poll rejections in empty state` test; the stale Tailwind v3 note is superseded by the v4 idiom.
- Claude CEO voice amendments (single-model coverage; Codex unavailable per model policy): spike-verified fact recorded in Task 4 (workload endpoints need NO nonce header — nonce is read-only identity verification); Task 2 centralizes reverse-engineered contracts as named constants with provenance comments; Task 1 Step 2b performs the two deferred shape verifications (registry response shape, goreleaser asset naming) before Tasks 4/13; Task 6 retries `discoverServer()` once on spawn failure (single-instance lock race with ToolHive.app) with test `spawn failure retries discovery once`; Task 9's banner Retry calls `startServer()` on typed connection errors (closes the dead-spawned-server recovery loop) with the affected test updated; Task 14 adds an optional `THV_INTEGRATION=1` live integration suite (skip-if-absent) covering spawn + write-back + discovery adoption.
<!-- /autoplan-accepted:ceo -->

<!-- autoplan-accepted:design -->

- App shell specified (Task 9): persistent nav Workloads/Registry/Settings above the route outlet with active-route highlighting; WorkloadDetail gains a back affordance to `/`; test `renders nav shell with active route`.
- Activation order fixed (Task 8): webview panel is created BEFORE `ensureServer()` — the panel never blocks on spawn (up-to-15s first-run window); test `activate creates panel before awaiting server`.
- Second empty state added (Task 9): healthy server + zero workloads renders friendly copy plus a "Browse registry" CTA; test `renders zero-workloads empty state with registry CTA`.
- Inline-state preservation rule (Task 9): the two-step delete confirmation and transient row errors are keyed by workload name and survive 2s poll re-renders; test `confirmation survives poll re-render`.
- Shared `ErrorBanner` component (Task 9) reused by Registry, Logs (Task 10), and Run form connection errors (Task 11); LogViewer gains empty-logs placeholder and error states; tests added per owning task.
- Retry pending feedback (Task 9): Retry disables with spinner while `startServer()` is in flight; concurrent invocations deduped in `ensureServer` (Task 6); test `retry button disabled while startServer pending`.
- Version-below-floor warning surfaces on the dashboard (Task 9) as a dismissible once-per-session banner in addition to Settings; test `renders version warning banner when versionBelowFloor`.
- Run form submit disabled while pending (Task 11) with a double-submit guard; connection errors distinguished from 4xx with a retry affordance; tests `submit disabled while pending`, `distinguishes connection errors from 4xx`.
- Plain no-server error is now the typed shared `ToolHiveNoServerError` (Task 2) matched via `err.name` — the suppression rule no longer matches message strings (Tasks 7, 9).
- Connect-only toggle renders user-facing helper text: "Takes effect after reloading the extension / restarting Podman Desktop" (Task 12).
<!-- /autoplan-accepted:design -->

<!-- autoplan-accepted:dx -->

- Agent-ready error content specified (Tasks 2/4): `ToolHiveApiError` message = `<METHOD> <path> failed: <status> <body-snippet>`; `ToolHiveConnectionError` carries `socketPath`, message = `<METHOD> <path> on unix:<socketPath> failed: <errno>`; new typed `ToolHiveDeleteTimeoutError` with recovery text ("stop already issued; verify with getWorkloadStatus before retrying delete") — the delete-timeout rejection no longer defeats the frontend's `err.name` routing.
- Spawn failures are diagnosable (Task 6): `stdio: ['ignore','ignore','pipe']`; `lastError` composed as `thv serve exited <code>: <last ~1KB of stderr>` plus structured `reason: 'no-binary' | 'spawn-failed' | 'spawn-timeout' | 'lock-race'` and `noBinary: boolean` on `ServerInfo` (Task 2) — UI gates (Task 13's download hint) branch on the structured field, never message text.
- Unbounded polling fixed (Task 9): the 2s poll pauses while the connection-error banner shows; Retry re-runs the recovery path and resumes polling on success (test updated).
- Installer is atomic (Task 13): download to `.thv.download.tmp`, checksum-verify, atomic rename, cleanup on failure with `expected <sha>, got <sha>` rejection — no poisoned locator cache; download hint gated on `noBinary: true` (test updated).
- Getting-started hardening: template pinned to a recorded SHA (Task 1); Step 2b fallbacks written (source-at-tag swagger, local spike data) (Task 1); optional early install smoke at Task 8 Step 4b (panel proven at T+8 tasks, not T+14).
- Documentation specified: README quickstart with prerequisites, two-command install, first-screen expectations, `connectOnly` reload caveat, `TOOLHIVE_PODMAN_SOCKET` escape hatch, `THV_INTEGRATION` flag (Task 14 Step 6); `toolhive.connectOnly` settings-UI description text written (Task 6).
- Registry 4xx bodies rendered sanitized and truncated to ~300 chars (Task 11); discovery candidate rejections each emit a `console.debug` reason line — no silent swallow (Task 5).
- Consistency: `RunForm` moved to `src/lib/` alongside StatusBadge/LogViewer/ErrorBanner; search debounce pinned at 300ms.
<!-- /autoplan-accepted:dx -->

<!-- autoplan-accepted:eng -->

- Short-lived RPC contract (F1): every `ToolHiveApi` method returns well inside the template MessageProxy's verified hard 10s timeout — `deleteWorkload` resolves `{stopIssued:true}` on stop-issued (frontend drives the 30s wait via `getWorkloadStatus` polling); `startServer` returns `{starting:true}` immediately (frontend polls `getServerInfo`); `installThv` is kick-off + `installState` polling via `getServerInfo` (`ServerInfo` gains `installState`/`installError`); `createWorkload` resolves `{name}` without depending on the response body. Tests updated per owning task.
- Error envelope across the RPC boundary (F2): `ToolHiveApiImpl` rejects with a serializable `{name, message, status?, socketPath?, reason?}` object; frontend `client.ts` hydrates it into the shared typed classes before rethrowing; pinned by a round-trip test through the REAL template MessageProxy (`error envelope round-trips through the real MessageProxy`).
- REST client hardening (F3/F6): every request carries a 10s timeout (`hung server rejects within 10s` test — a socket that accepts but never answers cannot leak one pending request per poll); every interpolated path segment is `encodeURIComponent`-encoded (`hostile workload name is URL-encoded` test).
- Server manager hardening (F4/F7/F8): numeric per-segment semver compare (`v0.100.0` NOT below floor, `v0.78.1` IS); failed `ensureServer` results are never cached — only in-flight calls dedupe (`manual start retries after a previous spawn failure`, `concurrent ensureServer calls share one spawn` tests); stale storageDir socket is unlinked before spawn (`stale storage socket is unlinked before spawn`); a discovered server on the extension's own storageDir socket is reclaimed as owned (`orphaned own server is reclaimed as owned`) — force-quit orphans get cleaned up, not adopted-forever.
- Delete semantics (F5/F12): stop-on-stopped captured in Task 1 Step 2b live check; `deleteWorkload` skips stop only when a pre-check status returns `stopped` (status match, not error-signature matching); delete/action failures are row-level transient errors — the table-replacing banner is for poll/connection failures only; keyed inline state for vanished rows is dropped (Task 9 tests: `delete flow is frontend-driven`, `failed stop surfaces transient row error`, `keyed state dropped for vanished rows`).
- Misc (F9/F10/F11/F13): create response shape captured in Step 2b; clipboard copy gains a graceful fallback (never a silent no-op); `ErrorBanner.svelte` added to Task 9's file list with its own component test; delete status-poll interval pinned at 2s and health-poll at 500ms; searchRegistry full-registry-per-keystroke noted as acceptable v1 scale.
- Scope Challenge result: scope accepted as-is (complexity gate tripped at >8 files/2+ classes; the 3-package template arrangement is the community pattern — a smaller arrangement would deviate from the proven template with no real savings; all speculative moving parts already cut in prior phases).
<!-- /autoplan-accepted:eng -->

## Review record

<!-- autoplan-accepted:ceo -->

- Task 7 produces `ToolHiveApiImpl` only; the backend `WorkloadPoller` class, its tests, its start/stop wiring in Task 8, and the Task 9 double-polling note are removed (P3 fewer moving parts: the webview's 2s `getWorkloads` interval is the only refresh mechanism in v1). Verification: Tasks 7/8 test lists as amended above.
- Task 10 includes a copy-to-clipboard button for the workload URL with a transient "Copied" state, plus the `copy button copies the workload URL` component test (P1 fidelity to the approved mockups).
- Deferred to TODOS.md: workload env-var edit UI (`POST /workloads/{name}/edit`) — real gap, not blocking v1.
- Declined (user constraint "Only MCP needed"): secrets management screen; client registration UI.
- Deferred item 3 (env-var edit) must not block the v1 ship path.
- `ensureServer` accepts `{ manual?: boolean }`; manual start spawns even when connectOnly is on (Task 6 test `manual start spawns even when connectOnly is true`); activation notifies only when `ServerInfo.lastError` is set — plain `mode:'none'` is a legitimate connect-only state (Task 8 tests updated).
- `startWorkload` delegates to `restartWorkload` (start = restart constraint) and `searchRegistry` filters `listRegistry` client-side by name/description substring; both tested in Task 7.
- `deleteWorkload` rejects with a typed timeout error when the workload never reaches `stopped` within 30s; never auto-DELETEs a possibly-running workload (Task 7 test with mock clock).
- Task 4 defines `ToolHiveConnectionError` for socket failures; the Workloads screen renders an error banner with Retry when `getWorkloads` rejects (Task 9 test `renders error banner when getWorkloads rejects`).
- `ServerInfo` gains `lastError?: string` and `versionBelowFloor?: boolean`; Task 6 adds spawn-exit-nonzero and version-floor tests; Task 12 (Settings) adds the `renders version warning when versionBelowFloor is true` test.
- The Workloads table binds its Package column to `Workload.package` (the API has no `image` field); `StatusBadge` renders unknown statuses as a grey badge with the raw status text; Delete uses a two-step inline `[Delete] [Cancel]` confirmation (Task 9).
- Tailwind wiring is concrete: `@tailwindcss/vite` plugin in `packages/frontend/vite.config.js` and `@import 'tailwindcss';` at the top of `src/app.css` (Task 9; Tailwind v4 idiom, no `tailwind.config.js`; no external "AI Lab config" reference).
- Task 13 owns the whole thv-download path end-to-end: `ThvInstaller.install()` resolves the latest release ≥ v0.79.0 (`listVersions` dropped as YAGNI), the `installThv()` RPC (exempt from the no-server rejection rule) with its delegation test, and the Settings "Download thv…" hint + test; Task 12 no longer forward-references Task 13 and Task 14 no longer wires `installThv`.
- Task 6 gains an informal real-binary spawn check after its tests pass (de-risks the single-instance-lock path early); the full clean-state checklist remains in Task 14.
- Task 1 commits `TODOS.md` (deferred env-var edit item) and `docs/` alongside the scaffold.
- The connect-only toggle is activation-scoped: it takes effect on the next extension reload, not hot (documented in Task 12).
- Task 4 adds client-level tests for logs, proxy-logs, status, version, and registry mapping.
- `startServer` is exempt from the no-server rejection rule and pinned by the Task 7 test `startServer calls ensureServer with manual true`.
- Task 14 checklist item 4 reworded: after a Podman Desktop restart exactly one ToolHive server exists (never two); server.json read-back is verified separately via the Task 6 informal spawn check using a discovered (not owned) server.
- Screen-state precedence pinned in Task 9: when `getServerInfo().mode === 'none'` the empty state replaces the table and plain no-server poll rejections are suppressed; the error banner renders only for typed errors; a successful `startServer` triggers a `getServerInfo` + `getWorkloads` refresh.
- Test environments: vitest with Node env for backend/shared, jsdom (or happy-dom) for frontend component tests.
- Tailwind wiring corrected to the v4 idiom: `@tailwindcss/vite` plugin + `@import 'tailwindcss';` — no `tailwind.config.js` (v4 auto-detects content).
- `deleteWorkload` proceeds to DELETE when stop returns non-2xx because the workload is already stopped (verify stop-on-stopped against the live v0.79 server); failed row actions surface a transient inline error (Task 9).
- StatusBadge unknown-status fallback is tested (`renders unknown status as grey badge with raw text`).
- ThvInstaller verifies the downloaded asset against the release checksums file before chmod; `rejects on checksum mismatch` test added.
- Round-3 (cap) amendments, verified as applied edits, not reviewer verdicts: the two typed error classes (`ToolHiveApiError`, `ToolHiveConnectionError`) live in `packages/shared` and the frontend matches on serialized `err.name` (instanceof does not cross the RPC boundary); Tasks 10/11/12 each register their routes in `App.svelte` and Task 9's row name links to `/workloads/:name`; Task 10 consumes `getWorkloads` (find-by-name) as the URL source; Task 6's informal spawn check also runs `discoverServer()` for read-back; the stop-on-stopped proceed-to-DELETE rule is pinned to a tolerant behavior-class match (status class + body signal, never exact body); Task 9 adds the `suppresses plain no-server poll rejections in empty state` test; the stale Tailwind v3 note is superseded by the v4 idiom.
- Claude CEO voice amendments (single-model coverage; Codex unavailable per model policy): spike-verified fact recorded in Task 4 (workload endpoints need NO nonce header — nonce is read-only identity verification); Task 2 centralizes reverse-engineered contracts as named constants with provenance comments; Task 1 Step 2b performs the two deferred shape verifications (registry response shape, goreleaser asset naming) before Tasks 4/13; Task 6 retries `discoverServer()` once on spawn failure (single-instance lock race with ToolHive.app) with test `spawn failure retries discovery once`; Task 9's banner Retry calls `startServer()` on typed connection errors (closes the dead-spawned-server recovery loop) with the affected test updated; Task 14 adds an optional `THV_INTEGRATION=1` live integration suite (skip-if-absent) covering spawn + write-back + discovery adoption.
<!-- /autoplan-accepted:ceo -->

<!-- autoplan-accepted:design -->

- App shell specified (Task 9): persistent nav Workloads/Registry/Settings above the route outlet with active-route highlighting; WorkloadDetail gains a back affordance to `/`; test `renders nav shell with active route`.
- Activation order fixed (Task 8): webview panel is created BEFORE `ensureServer()` — the panel never blocks on spawn (up-to-15s first-run window); test `activate creates panel before awaiting server`.
- Second empty state added (Task 9): healthy server + zero workloads renders friendly copy plus a "Browse registry" CTA; test `renders zero-workloads empty state with registry CTA`.
- Inline-state preservation rule (Task 9): the two-step delete confirmation and transient row errors are keyed by workload name and survive 2s poll re-renders; test `confirmation survives poll re-render`.
- Shared `ErrorBanner` component (Task 9) reused by Registry, Logs (Task 10), and Run form connection errors (Task 11); LogViewer gains empty-logs placeholder and error states; tests added per owning task.
- Retry pending feedback (Task 9): Retry disables with spinner while `startServer()` is in flight; concurrent invocations deduped in `ensureServer` (Task 6); test `retry button disabled while startServer pending`.
- Version-below-floor warning surfaces on the dashboard (Task 9) as a dismissible once-per-session banner in addition to Settings; test `renders version warning banner when versionBelowFloor`.
- Run form submit disabled while pending (Task 11) with a double-submit guard; connection errors distinguished from 4xx with a retry affordance; tests `submit disabled while pending`, `distinguishes connection errors from 4xx`.
- Plain no-server error is now the typed shared `ToolHiveNoServerError` (Task 2) matched via `err.name` — the suppression rule no longer matches message strings (Tasks 7, 9).
- Connect-only toggle renders user-facing helper text: "Takes effect after reloading the extension / restarting Podman Desktop" (Task 12).
<!-- /autoplan-accepted:design -->

<!-- autoplan-accepted:dx -->

- Agent-ready error content specified (Tasks 2/4): `ToolHiveApiError` message = `<METHOD> <path> failed: <status> <body-snippet>`; `ToolHiveConnectionError` carries `socketPath`, message = `<METHOD> <path> on unix:<socketPath> failed: <errno>`; new typed `ToolHiveDeleteTimeoutError` with recovery text ("stop already issued; verify with getWorkloadStatus before retrying delete") — the delete-timeout rejection no longer defeats the frontend's `err.name` routing.
- Spawn failures are diagnosable (Task 6): `stdio: ['ignore','ignore','pipe']`; `lastError` composed as `thv serve exited <code>: <last ~1KB of stderr>` plus structured `reason: 'no-binary' | 'spawn-failed' | 'spawn-timeout' | 'lock-race'` and `noBinary: boolean` on `ServerInfo` (Task 2) — UI gates (Task 13's download hint) branch on the structured field, never message text.
- Unbounded polling fixed (Task 9): the 2s poll pauses while the connection-error banner shows; Retry re-runs the recovery path and resumes polling on success (test updated).
- Installer is atomic (Task 13): download to `.thv.download.tmp`, checksum-verify, atomic rename, cleanup on failure with `expected <sha>, got <sha>` rejection — no poisoned locator cache; download hint gated on `noBinary: true` (test updated).
- Getting-started hardening: template pinned to a recorded SHA (Task 1); Step 2b fallbacks written (source-at-tag swagger, local spike data) (Task 1); optional early install smoke at Task 8 Step 4b (panel proven at T+8 tasks, not T+14).
- Documentation specified: README quickstart with prerequisites, two-command install, first-screen expectations, `connectOnly` reload caveat, `TOOLHIVE_PODMAN_SOCKET` escape hatch, `THV_INTEGRATION` flag (Task 14 Step 6); `toolhive.connectOnly` settings-UI description text written (Task 6).
- Registry 4xx bodies rendered sanitized and truncated to ~300 chars (Task 11); discovery candidate rejections each emit a `console.debug` reason line — no silent swallow (Task 5).
- Consistency: `RunForm` moved to `src/lib/` alongside StatusBadge/LogViewer/ErrorBanner; search debounce pinned at 300ms.
<!-- /autoplan-accepted:dx -->

<!-- autoplan-accepted:eng -->

- Short-lived RPC contract (F1): every `ToolHiveApi` method returns well inside the template MessageProxy's verified hard 10s timeout — `deleteWorkload` resolves `{stopIssued:true}` on stop-issued (frontend drives the 30s wait via `getWorkloadStatus` polling); `startServer` returns `{starting:true}` immediately (frontend polls `getServerInfo`); `installThv` is kick-off + `installState` polling via `getServerInfo` (`ServerInfo` gains `installState`/`installError`); `createWorkload` resolves `{name}` without depending on the response body. Tests updated per owning task.
- Error envelope across the RPC boundary (F2): `ToolHiveApiImpl` rejects with a serializable `{name, message, status?, socketPath?, reason?}` object; frontend `client.ts` hydrates it into the shared typed classes before rethrowing; pinned by a round-trip test through the REAL template MessageProxy (`error envelope round-trips through the real MessageProxy`).
- REST client hardening (F3/F6): every request carries a 10s timeout (`hung server rejects within 10s` test — a socket that accepts but never answers cannot leak one pending request per poll); every interpolated path segment is `encodeURIComponent`-encoded (`hostile workload name is URL-encoded` test).
- Server manager hardening (F4/F7/F8): numeric per-segment semver compare (`v0.100.0` NOT below floor, `v0.78.1` IS); failed `ensureServer` results are never cached — only in-flight calls dedupe (`manual start retries after a previous spawn failure`, `concurrent ensureServer calls share one spawn` tests); stale storageDir socket is unlinked before spawn (`stale storage socket is unlinked before spawn`); a discovered server on the extension's own storageDir socket is reclaimed as owned (`orphaned own server is reclaimed as owned`) — force-quit orphans get cleaned up, not adopted-forever.
- Delete semantics (F5/F12): stop-on-stopped captured in Task 1 Step 2b live check; `deleteWorkload` skips stop only when a pre-check status returns `stopped` (status match, not error-signature matching); delete/action failures are row-level transient errors — the table-replacing banner is for poll/connection failures only; keyed inline state for vanished rows is dropped (Task 9 tests: `delete flow is frontend-driven`, `failed stop surfaces transient row error`, `keyed state dropped for vanished rows`).
- Misc (F9/F10/F11/F13): create response shape captured in Step 2b; clipboard copy gains a graceful fallback (never a silent no-op); `ErrorBanner.svelte` added to Task 9's file list with its own component test; delete status-poll interval pinned at 2s and health-poll at 500ms; searchRegistry full-registry-per-keystroke noted as acceptable v1 scale.
- Scope Challenge result: scope accepted as-is (complexity gate tripped at >8 files/2+ classes; the 3-package template arrangement is the community pattern — a smaller arrangement would deviate from the proven template with no real savings; all speculative moving parts already cut in prior phases).
<!-- /autoplan-accepted:eng -->

## CEO Review Output (autoplan, 2026-12-16)

### Reality rows

7/7 tier-1 rows worked; `PLAN_REALITY: phase=ceo rows=7/7 verdict=complete`; `unverified=2` (registry response shape, goreleaser asset naming — both moved to Task 1 Step 2b early verification).

### NOT in scope (each with rationale)

- **Secrets management screen** — declined: user constraint "Only MCP needed".
- **Client registration UI (thv clients)** — declined: same constraint. CEO voice recommends it as the v1.1 adoption lever — surfaced at the Phase 4 gate, not silently added.
- **Workload env-var edit UI** — deferred to TODOS.md (P2; not blocking).
- **Registry server detail page, groups management UI, state-change toasts** — skipped: P2/P3 (boil lakes / spam risk).
- **Catalog publishing** — deferred 10x lever; revisit after Task 14 smoke test.
- **Kubernetes/OpenShift surface** — out of scope: local-podman is a deliberate v1 choice.

### What already exists

- `extension-template-full` — scaffold, build plumbing, RPC MessageProxy, `__mocks__/` (Task 1 reuses wholesale).
- Kind/minikube/kubectl-cli patterns — runtime binary download + `provider.getContainerConnections()` socket resolution (Tasks 3, 6, 13).
- AI Lab pattern — monorepo layout, Svelte 5 + tinro + Tailwind v4 webview, backend-proxy RPC (Tasks 8–12).
- The user's own `thv` v0.79.1 install + running ToolHive.app server — adopted, never replaced (Tasks 5–6).
- ToolHive REST API + OpenAPI spec — the entire management surface; zero reimplementation.

### Dream state delta

CURRENT (CLI + separate app) → THIS PLAN (workload dashboard, registry, run, logs inside Podman Desktop; extension owns nothing ToolHive owns) → 12-MONTH IDEAL (Podman Desktop as the single MCP cockpit: secrets, client registration, edit, catalog distribution; ToolHive-pods grouping if upstream builds it). This plan delivers ~60% of the ideal's daily-driver value at ~15% of the surface.

### Diagrams

System architecture:

```
 Podman Desktop (Electron main)                 podman machine (applehv)
 ┌────────────────────────────────┐             ┌──────────────────────────┐
 │ Webview (Svelte 5)             │             │ thv serve (REST v1beta)  │
 │  Workloads/Detail/Registry/    │  postMessage│  unix socket             │
 │  Run/Settings screens          │◄───────────►│  ▲        ▲              │
 └───────────────┬────────────────┘  RpcBrowser │  │        │              │
                 │                              │  └────────┼──────────────┘
                 │ RpcExtension (backend ext)   │ unix-socket HTTP
 ┌───────────────▼────────────────┐             │  container
 │ ServerManager ─ ToolHiveRestClient ─────────┘  API
 │  discover → adopt | spawn → own               │
 │  kill only owned (SIGTERM→SIGKILL)            ▼
 └────────────────────────────────┘   workload + egress + dns containers
```

Data flow (create workload, shadow paths): `RunForm → createWorkload RPC → ToolHiveRestClient POST /workloads → thv serve → podman socket → 3 containers`; shadow: nil name/image → form validation rejects; API 4xx → `ToolHiveApiError` → inline form error; socket gone → `ToolHiveConnectionError` → banner + Retry→startServer; 202-then-starting → poll until running/failed.

State machine (ServerManager):

```
 [init] ──discover──► ADOPTED(discovered) ──┐ never killed
    │ no server                            │
    ├─connectOnly & !manual──► NONE(lastError?) ──manual start──┐
    └─spawn──► SPAWNING ──health ok──► SPAWNED(owned) ◄─────────┘
                  │ child exit / 15s timeout                      │
                  └──retry discovery once──► ADOPTED | NONE ──shutdown──► [killed only if owned]
```

Error flow: every RPC rejection is typed (`ToolHiveApiError` | `ToolHiveConnectionError` | plain no-server) → precedence: mode:none suppresses plain rejections; typed → banner+Retry(+startServer on connection error); row-action failures → transient inline error; activate-time `lastError` → PD notification.

Deployment sequence: `npm run build → podman build → podman desktop extension install → activate (discover|spawn) → panel` — Rollback: `podman desktop extension remove` + deactivate kills owned server. No migrations; nothing persists outside extension storage.

Stale diagram audit: the design doc's architecture diagram predates the poller removal — UI refresh is frontend-poll-only; no other ASCII diagrams exist in touched files. Owner: Task 9 implementer updates the design-doc diagram if it renders the poller.

### Error & Rescue Registry (implementation-ready)

| Method/codepath            | What can go wrong                             | Exception class             | Rescued? | Rescue action                                     | User sees                           |
| -------------------------- | --------------------------------------------- | --------------------------- | -------- | ------------------------------------------------- | ----------------------------------- |
| discoverServer             | stale server.json (dead pid / missing socket) | —                           | Y        | skip candidate → next → undefined                 | empty state                         |
| discoverServer             | nonce mismatch                                | —                           | Y        | reject candidate                                  | empty state                         |
| ServerManager.ensureServer | spawn child exits non-zero (lock race)        | —                           | Y        | re-discover once → adopt or mode:none + lastError | empty state + reason / notification |
| ServerManager.ensureServer | health poll timeout 15s                       | —                           | Y        | kill child, lastError                             | notification                        |
| RestClient.request         | socket connect refused                        | ToolHiveConnectionError     | Y        | typed reject                                      | banner + Retry→startServer          |
| RestClient.request         | non-2xx                                       | ToolHiveApiError            | Y        | typed reject                                      | inline error / banner               |
| ApiImpl.deleteWorkload     | never reaches stopped in 30s                  | Error(typed msg)            | Y        | reject, no DELETE                                 | transient row error                 |
| ApiImpl.deleteWorkload     | stop-on-stopped 4xx                           | —                           | Y        | tolerant match → proceed to DELETE                | none                                |
| ApiImpl (no server)        | any workload call                             | Error('no toolhive server') | Y        | suppressed in empty state; banner otherwise       | empty state                         |
| RpcExtension channel       | message malformed/timeout                     | —                           | Y        | RpcBrowser promise rejects                        | banner                              |
| ThvInstaller.install       | checksum mismatch                             | Error                       | Y        | reject, no file                                   | settings error                      |
| activate                   | panel/html load failure                       | —                           | Y        | try/catch → notification                          | notification                        |

### Failure Modes Registry

| Codepath       | Failure mode                  | Rescued?    | Test?        | User sees?               | Logged? |
| -------------- | ----------------------------- | ----------- | ------------ | ------------------------ | ------- |
| discoverServer | dead pid                      | Y           | Y            | empty state              | Y       |
| discoverServer | nonce mismatch                | Y           | Y            | empty state              | Y       |
| ensureServer   | lock race spawn fail          | Y           | Y            | empty state+reason       | Y       |
| ensureServer   | binary missing                | Y           | Y            | empty state+reason       | Y       |
| ensureServer   | version below floor           | Y           | Y            | warning in Settings      | Y       |
| RestClient     | connection refused            | Y           | Y            | banner+Retry             | Y       |
| RestClient     | API 4xx/5xx                   | Y           | Y            | inline/banner            | Y       |
| deleteWorkload | stop timeout                  | Y           | Y            | row error                | Y       |
| createWorkload | duplicate name 4xx            | Y           | Y            | inline form error        | Y       |
| Workloads poll | plain no-server rejects       | Y           | Y            | suppressed (empty state) | Y       |
| shutdown       | owned server survives SIGTERM | Y (SIGKILL) | Y (fake-thv) | none                     | Y       |
| installer      | checksum mismatch             | Y           | Y            | settings error           | Y       |

0 CRITICAL GAPS (no row with RESCUED=N, TEST=N, USER SEES=Silent).

### Completion Summary

```
+====================================================================+
|            MEGA PLAN REVIEW — COMPLETION SUMMARY                   |
+====================================================================+
| Mode selected        | SELECTIVE EXPANSION (autoplan override)     |
| System Audit         | greenfield; repo initialized for review;    |
|                      | no prior history/TODO/FIXME debt            |
| Step 0               | spec loop 3 rounds: 7->8->8.5/10; 36 found, |
|                      | 26 reviewer-confirmed, 10 post-cap-verified  |
| Section 1 (Arch)     | 0 new issues (diagram written)              |
| Section 2 (Errors)   | 12 codepath rows, 0 GAPS                    |
| Section 3 (Security) | 0 issues, 0 High severity                   |
| Section 4 (Data/UX)  | 9 edge cases mapped, 0 unhandled            |
| Section 5 (Quality)  | 0 issues                                     |
| Section 6 (Tests)    | Diagram produced, 0 gaps (live suite added)  |
| Section 7 (Perf)     | 0 issues (2s local poll trivial)             |
| Section 8 (Observ)   | 0 gaps (extension console + notifications)   |
| Section 9 (Deploy)   | 0 risks (uninstall = rollback)               |
| Section 10 (Future)  | Reversibility: 5/5, debt items: 1 (contract  |
|                      | drift - mitigated by constants + live suite) |
| Section 11 (Design)  | 1 minor issue (loading state - amended)      |
+--------------------------------------------------------------------+
| NOT in scope         | written (6 items)                           |
| What already exists  | written                                      |
| Dream state delta    | written                                      |
| Error/rescue registry| 12 rows, 0 CRITICAL GAPS                     |
| Failure modes        | 13 rows, 0 CRITICAL GAPS                     |
| TODOS.md updates     | 1 item (env-var edit UI)                     |
| Scope proposals      | 8 proposed, 2 accepted (+7 amended fixes)    |
| CEO plan             | written (~/.gstack/projects/.../ceo-plans/)  |
| Outside voice        | codex unavailable (model policy); Claude     |
|                      | subagent completed [single-model]            |
| Lake Score           | N/A (no scored questions)                    |
| Diagrams produced    | 5 (arch, data flow, state, error, deploy)    |
| Stale diagrams found | 1 (design-doc arch diagram, owner assigned)  |
| Unresolved decisions | 4 (surfaced to Phase 4 gate, listed below)   |
| Reality rows         | 7/7 rows (PLAN_REALITY complete), 2 unverified|
+====================================================================+
```

### Unresolved decisions (to Phase 4 gate)

1. Publisher/ownership strategy before any publishing (`akundu` personal vs. upstream contribution).
2. Product-ceiling advisory: client registration as the v1.1 TODOS priority (user-declined for v1).
3. Upstream-contribution posture (offer to stacklok/toolhive after Task 14 smoke test).
4. Optional: Codex model-policy repair for later phases' outside coverage (`GSTACK_CODEX_MODEL` / `plan_review_tier host`).

## Design Review Output (autoplan, 2026-12-21)

### Litmus scorecard (single-model; Codex N/A)

```
DESIGN OUTSIDE VOICES — LITMUS SCORECARD:
  Check                                    Claude  Codex  Consensus
  1. Brand unmistakable in first screen?   YES     N/A     YES
  2. One strong visual anchor?             YES     N/A     YES
  3. Scannable by headlines only?          YES     N/A     YES
  4. Each section has one job?             YES     N/A     YES
  5. Cards actually necessary?             YES     N/A     YES  (registry cards ARE the interaction)
  6. Motion improves hierarchy?            n/a     N/A     n/a  (minimal-motion app UI)
  7. Premium without decorative shadows?   YES     N/A     YES
  Hard rejections triggered:               none
```

### Pass ratings (before → after amendments)

- Pass 1 Info Architecture: 6 → **9** (app shell + nav + back affordance specified)
- Pass 2 Interaction States: 7 → **9** (second empty state, cross-screen banners, pending states, zero-results)
- Pass 3 Journey & Arc: 7 → **9** (panel-first activation removes the 15s dead window; recovery loop complete)
- Pass 4 AI Slop (OPERATE mode): 8 → **9** (utility language, no card-grid dashboard, host design system)
- Pass 5 Design System: 7 → **8** (no DESIGN.md — flagged gap; alignment is to @podman-desktop/ui-svelte, the host's own system, per approved decision)
- Pass 6 Responsive & A11y: 5 → **8** (baseline spec added: horizontal table scroll, real buttons, focus-on-route, aria-labels; desktop-only surface)
- Pass 7 Decisions: 10 resolved (auto-decided amendments), 0 new deferred

**Overall design score: 6.5/10 → 8/10** (lowest pass governs: Pass 5 at 8).

### NOT in scope (design)

- Bespoke design system / DESIGN.md — deferred: the extension intentionally inherits Podman Desktop's native design system.
- Mobile/touch layouts — n/a: desktop webview surface only.
- Animations beyond pending spinners — skipped (OPERATE mode: minimal motion).

### What already exists (design)

- `@podman-desktop/ui-svelte` component library (Podman Desktop's own design system) — buttons, badges, inputs.
- The user-approved session mockups (chat-scratch HTML) — visual reference for layout and hierarchy.

### Design Review Completion Summary

```
+====================================================================+
|         DESIGN PLAN REVIEW — COMPLETION SUMMARY                    |
+====================================================================+
| System Audit         | No DESIGN.md (flagged); UI scope: 5 screens  |
| Step 0               | initial 6.5/10; shell/states/a11y gaps       |
| Pass 1  (Info Arch)  | 6/10 → 9/10 after fixes                      |
| Pass 2  (States)     | 7/10 → 9/10 after fixes                      |
| Pass 3  (Journey)    | 7/10 → 9/10 after fixes                      |
| Pass 4  (AI Slop)    | 8/10 → 9/10 after fixes                      |
| Pass 5  (Design Sys) | 7/10 → 8/10 after fixes                      |
| Pass 6  (Responsive) | 5/10 → 8/10 after fixes                      |
| Pass 7  (Decisions)  | 10 resolved, 0 deferred                       |
+--------------------------------------------------------------------+
| NOT in scope         | written (3 items)                            |
| What already exists  | written                                       |
| TODOS.md updates     | 0 new                                         |
| Approved Mockups     | 0 generated this phase (session mockups reused)|
| Decisions made       | 10 added to plan                              |
| Decisions deferred   | 0                                             |
| Overall design score | 6.5/10 → 8/10                                 |
+====================================================================+
```

Plan is design-complete (all passes 8+). Run /design-review after implementation for visual QA of the rendered extension.

## DX Review Output (autoplan, 2026-12-21)

### Developer Persona Card

Who: platform-savvy AI-tooling developer (the extension's own user) who runs ToolHive MCP servers for coding-agent workflows and lives inside Podman Desktop. Context: wants MCP workloads managed where containers are already visible; switches tools at the first dead end. Tolerance: ~3 minutes from install to seeing their workloads. Expects: zero-config adopt path, typed errors, no message-string fragility.

### Developer Empathy Narrative

"I install the extension, click ToolHive, and within seconds my three running MCP servers are rows in a table inside Podman Desktop — same tool I keep open all day. I stop one, run a new one from the registry, and never open a terminal. If something breaks, the banner tells me what failed against which socket and Retry actually fixes it. If my thv is too old, I get a dismissible warning, not a wall."

### Competitive DX Benchmark

| Tool                    | Start → result                        | Time + evidence                           | DX choice                                | Source                        |
| ----------------------- | ------------------------------------- | ----------------------------------------- | ---------------------------------------- | ----------------------------- |
| Kind extension          | install → create cluster              | ~5 min (reported docs)                    | runtime binary download + version picker | podman-desktop/extension-kind |
| This plan (post-review) | install extension → workloads visible | ~3-4 min [estimated: build+install+adopt] | adopt-first, zero-config spawn           | plan Tasks 8/14               |
| ToolHive CLI alone      | install thv → thv run                 | ~5 min (docs)                             | terminal-first                           | stacklok/toolhive docs        |

TTHW target: **Competitive (2–5 min)** — adopted-server path needs no config; spawn path adds ≤15s health wait. (Override 0C auto-decided: Competitive is the honest target; Champion would require catalog distribution, a deferred gate item.)

### Magical Moment Specification

The moment: opening the ToolHive panel seconds after install and seeing your LIVE MCP workloads (adopted server path — zero config, zero spawn). Vehicle: already in the plan (adopt-first + panel-first activation). Implementation requirement: none beyond existing Tasks 5–9.

### Developer Journey Map

```
STAGE           | DEVELOPER DOES                | FRICTION POINTS            | STATUS
1. Discover     | sees extension in PD catalog/ | none (catalog deferred)    | ok
2. Install      | podman build + extension install | pinned template; README   | fixed
3. Hello World  | opens panel → workloads render | early smoke at T+8;       | fixed
4. Real Usage   | run/stop/delete/browse logs   | typed errors, poll pause   | fixed
5. Debug        | reads banner/lastError        | stderr capture, debug logs | fixed
6. Upgrade      | thv updates; extension floor  | warn-not-block version     | ok
```

### First-Time Developer Confusion Report (post-fixes)

T+0:00 installs image, opens panel — loading state, then workloads (or empty state with Browse-registry CTA). T+0:30 tries Run form — submits, pending spinner, lands on dashboard. T+2:00 kills spawned server by accident — poll pauses, banner names socket + errno, Retry restarts. T+3:00 old thv — dismissible warning. Final state: succeeded. (Pre-fix risks — string-matched errors, unbounded polling, silent spawn failure — all amended.)

### NOT in scope (DX)

- Catalog distribution (Champion TTHW) — deferred 10x lever (gate item).
- Telemetry/TTHW instrumentation — skipped: local personal tool; boomerang via /devex-review manual run.
- Community channels — personal tool; posture is the upstream-contribution gate item.
- `toolhive.podmanSocket` config key — documented env passthrough (`TOOLHIVE_PODMAN_SOCKET`) suffices for v1.

### What already exists (DX)

- extension-template-full scaffolding + build pipeline; Kind's download pattern; the spike-verified live reference server; `thv` CLI docs.

### DX Review Scorecard

```
+====================================================================+
|              DX PLAN REVIEW — SCORECARD                             |
+====================================================================+
| Dimension            | Score  | Prior  | Trend  |
|----------------------|--------|--------|--------|
| Getting Started      |  8/10  | 6.5/10 | up     |
| API/CLI/SDK          |  9/10  |  7/10  | up     |
| Error Messages       |  7/10  |  5/10  | up (cap lifted) |
| Documentation        |  8/10  |  5/10  | up     |
| Upgrade Path         |  7/10  |  7/10  | flat   |
| Dev Environment      |  8/10  |  8/10  | flat   |
| Community            |  5/10  |  5/10  | flat (personal tool; gate item) |
| DX Measurement       |  6/10  |  5/10  | up     |
+--------------------------------------------------------------------+
| TTHW                 |  ~3 min | ~5 min | up     |
| Competitive Rank     | Competitive                                   |
| Magical Moment       | designed via adopt-first panel                 |
| Product Type         | Developer tool (Podman Desktop extension)      |
| Mode                 | DX POLISH (autoplan override)                  |
| Overall DX           |  7/10  |  6/10  | up     |
+--------------------------------------------------------------------+
| DX PRINCIPLE COVERAGE                                                |
| Zero Friction       | covered (adopt-first, zero-config spawn)       |
| Learn by Doing      | covered (dashboard-first; README quickstart)   |
| Fight Uncertainty   | covered (typed errors + recovery text)         |
| Opinionated + Escape Hatches | covered (connectOnly, TOOLHIVE_PODMAN_SOCKET) |
| Code in Context     | covered (real workload data, real errors)      |
| Magical Moments     | covered (live workloads at first open)         |
| Agents Are Users    | covered (structured errors, stable err.name)   |
+====================================================================+
```

Residual: Community 5 and DX Measurement 6 are honest floors for a personal tool, not adoption blockers; Error Messages 7 residual = no error-code doc anchor registry (deferred with upstream-doc gate item).

### DX Implementation Checklist

```
[ ] Time to hello world < 5 min (build+install+adopt ~3-4 min)
[ ] Installation is two commands (documented in README)
[ ] First run produces meaningful output (live workloads)
[ ] Magical moment delivered via adopt-first panel
[ ] Every error message meets the agent-ready contract (all CAP6 items amended)
[ ] API/CLI naming is guessable (getWorkloads/stopWorkload/startWorkload…)
[ ] Every parameter has a sensible default (connectOnly=false, poll 2s, debounce 300ms)
[ ] Docs have copy-paste examples that actually work (Task 14 Step 6)
[ ] Upgrade path documented (version floor warn-not-block)
[ ] TypeScript types included (shared contracts)
[ ] Works headless in CI (THV_INTEGRATION gate; vitest Node/jsdom)
```

## Eng Review Output (autoplan, 2026-12-21)

### ENG DUAL VOICES — CONSENSUS TABLE (single-model; Codex N/A)

| Dimension                           | Claude                                                                                                                | Codex | Consensus            |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----- | -------------------- |
| 1. Architecture sound?              | Yes — with two critical template-integration flaws found and fixed (F1 RPC timeout, F2 error flattening)              | N/A   | Yes after amendments |
| 2. Test coverage sufficient?        | Yes after amendments — every Review Focus item and every new branch has a named test; live integration suite optional | N/A   | Yes                  |
| 3. Perf risks + budget/bench named? | Yes — 2s poll trivial, 10s client timeout bounds every request, intervals pinned                                      | N/A   | Yes                  |
| 4. Security threats covered?        | 0 concrete harms — local unix socket trust model, checksummed installer, sanitized 4xx rendering, URL-encoded paths   | N/A   | Yes                  |
| 5. Error paths handled?             | Yes after amendments — typed envelope survives RPC; no silent failures (debug logs on discovery rejection)            | N/A   | Yes                  |
| 6. Deployment risk manageable?      | Yes — uninstall = rollback; orphan reclaim + stale-socket cleanup added                                               | N/A   | Yes                  |

### Architecture (Section 1)

Dependency graph unchanged from the CEO phase diagram — amendments deepened contracts, not structure. Design-twice check: the plan's shape (3-package monorepo, backend proxy, shared contracts) vs the alternative (single-package extension with inline types) — the monorepo hides MORE behind LESS (shared typed contracts behind one import boundary), and it is the template/AI-Lab-proven shape. Red-flag screen: no shallow modules (REST client = one request helper behind 12 methods), no information leakage (wire shapes parsed into domain types at the boundary via envelope hydration), no temporal decomposition (locator/discovery/manager split by knowledge owned), no split ownership (ServerManager is the single owner of server state). 2 critical + 1 high findings, all amended.

### Code Quality (Section 2)

Naming consistent (getWorkloads/stopWorkload/... mirror the API); directories unified (src/lib for shared components); no shared-code extraction opportunities beyond the template (the rubric's two-caller test fails everywhere else). 1 finding (ErrorBanner missing from file list) — amended.

### Test Review (Section 3)

```
CODE PATHS                                              USER FLOWS
[+] discoverServer (T5)                                 [+] Open dashboard first time
  ├── [TESTED] healthy / dead pid / nonce mismatch         ├── [TESTED] loading → workloads (T9)
  └── [TESTED] missing files + debug reason lines          ├── [TESTED] empty state + Start (T9)
[+] ensureServer (T6)                                      └── [TESTED] zero-workloads CTA (T9)
  ├── [TESTED] adopt / spawn / connect-only / manual     [+] Delete a workload
  ├── [TESTED] failure / retry / dedup / reclaim /          ├── [TESTED] confirm → stopIssued → poll →
  │     stale-socket / version-floor (amended)                 finalize (T9, amended)
[+] ToolHiveRestClient (T4)                                 └── [TESTED] timeout guidance (T9)
  ├── [TESTED] all endpoints + typed errors              [+] Recover from dead server
  └── [TESTED] timeout + URL-encoding (amended)            ├── [TESTED] banner → Retry → startServer →
[+] ToolHiveApiImpl (T7)                                      poll → resume (T9, amended)
  ├── [TESTED] delegation / envelope / short-lived        [+] Run a new server
  └── [TESTED] contract / no-server (amended)               ├── [TESTED] form → pending → navigate (T11)
[+] MessageProxy round-trip (T7, amended)                   └── [TESTED] 4xx vs connection (T11)
  └── [TESTED] error envelope survives                  [+] Download thv
[+] extension wiring (T8)                                   └── [TESTED] kick-off → installState poll (T13)
  └── [TESTED] panel-first / notify gating              [+] Toggle connect-only
Legend: [TESTED] = named test in the plan's task lists                        └── [TESTED] helper text + config write (T12)
COVERAGE: 100% of diagrammed paths have named tests (post-amendment). GAPS: 0.
```

LLM/eval scope: none (no LLM steps). Test Plan Artifact: `$GSTACK_STATE_ROOT/projects/<slug>/akundu-no-branch-eng-review-test-plan-20261221-054208.md`.

### Performance (Section 4)

No N+1s (single REST call per operation); memory trivial; the 2s poll is one local unix-socket GET; the 10s request timeout bounds every call; intervals pinned (poll 2s, health 500ms, delete-wait 2s, recovery 1s). 0 issues.

### Failure modes (post-amendment)

All 13 CEO-registry rows remain accurate; the 5 new failure modes (hung server, orphaned owned server, stale socket, poisoned installer cache, error-flattening) each gained a named test — 0 critical gaps.

### NOT in scope (eng)

- Browser-automation e2e against live Podman Desktop — Task 14 manual smoke checklist covers it for v1.
- Per-method MessageProxy timeout overrides — short-lived contract methods chosen instead (P3 fewer moving parts).

### What already exists (eng)

Template MessageProxy + spec (extended, not forked); template **mocks**; `@testing-library/svelte` (Svelte-5-compatible, verified in template); tinro+Svelte 5 combination (proven by the template itself).

### Worktree parallelization strategy

Sequential implementation, no parallelization opportunity — one primary module stream with hard interface dependencies (shared → client → manager → RPC → UI); the tasks already encode the order.

### Eng Completion Summary

- Step 0: Scope Challenge — scope accepted as-is (complexity gate tripped; original arrangement kept per community-pattern argument)
- Reality rows: 7/7 applicable rows emitted (`PLAN_REALITY: ... verdict=complete`), 3 unverified premises (all moved to Task 1 Step 2b live capture)
- Architecture Review: 3 issues found (2 critical, 1 high) — all amended
- Code Quality Review: 1 issue found — amended
- Test Review: diagram produced, 0 gaps post-amendment
- Performance Review: 0 issues found
- NOT in scope: written | What already exists: written
- TODOS.md updates: 0 new (env-var edit item stands)
- Failure modes: 0 critical gaps
- Unresolved decisions: 0 in this review
- Outside voice: codex unavailable (model policy; rechecked at eng phase); native Claude subagent completed [single-model]
- Parallelization: sequential
- Lake Score: N/A

## Implementation Tasks

Synthesized across all four review phases. All substantive findings were amended INTO the plan's 14 tasks (see Review record accepted obligations per phase). Cross-phase standalone tasks:

- [ ] **T1 (P1, human: ~2h / CC: ~15min)** — backend — Task 1 Step 2b early shape verifications (registry/create/stop-on-stopped responses + goreleaser asset naming)
  - Surfaced by: CEO voice Finding C + eng voice F5/F9 — deferred verifications gate Tasks 4/7/13
  - Files: recorded into plan Notes for the implementer
  - Verify: all answers written into the plan before Task 4 begins

- [ ] **T2 (P2, human: ~30min / CC: ~5min)** — tooling — file upstream documentation request for `server.json` + nonce protocol on stacklok/toolhive
  - Surfaced by: CEO voice Finding A — reverse-engineered contracts need upstream visibility
  - Files: none (GitHub issue; user-facing action confirmed at gate)
  - Verify: issue URL recorded in the design doc

- [ ] **T3 (P2, human: ~1h / CC: ~10min)** — frontend — App shell nav + shared ErrorBanner component (Task 9)
  - Surfaced by: Design voice F1/F5 — nav shell unspecified; error treatment local to Workloads
  - Files: packages/frontend/src/App.svelte, packages/frontend/src/lib/ErrorBanner.svelte
  - Verify: `renders nav shell with active route` + `ErrorBanner renders typed error with retry` tests pass

- [ ] **T4 (P2, human: ~1h / CC: ~10min)** — frontend — Interaction-state polish: zero-workloads CTA, poll-state preservation, pending buttons, version banner (Task 9/11)
  - Surfaced by: Design voice F3/F4/F6/F7/F8
  - Files: packages/frontend/src/routes/Workloads.svelte, packages/frontend/src/lib/RunForm.svelte
  - Verify: the five named Task 9/11 tests pass

- [ ] **T5 (P1, human: ~2h / CC: ~15min)** — backend — Agent-ready error contract: serializable envelope + client hydration + short-lived RPC methods (Tasks 2/4/7)
  - Surfaced by: DX voice CAP6 1-5 + eng voice F1/F2 (critical: template MessageProxy 10s timeout and string flattening)
  - Files: packages/shared/src/types.ts, packages/frontend/src/api/client.ts, packages/backend/src/toolhive-rest-client.ts, packages/backend/src/api-impl.ts
  - Verify: `error envelope round-trips through the real MessageProxy` + `deleteWorkload issues stop and returns immediately` + `startServer ... returns fast` tests pass

- [ ] **T6 (P2, human: ~2h / CC: ~15min)** — full-stack — Resilience: hung-server timeout, URL-encoding, orphan reclaim, stale-socket cleanup, atomic installer, installState polling (Tasks 4/6/13)
  - Surfaced by: eng voice F3/F6/F7/F8 + DX voice CAP6 6-7
  - Files: packages/backend/src/toolhive-rest-client.ts, packages/backend/src/server-manager.ts, packages/backend/src/thv-installer.ts
  - Verify: the six named Task 4/6/13 tests pass

## GSTACK REVIEW REPORT

| Review         | Trigger                               | Why                             | Runs | Status             | Findings                                                                                                                                                               |
| -------------- | ------------------------------------- | ------------------------------- | ---- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CEO Review     | `/plan-ceo-review` (via /autoplan)    | Scope & strategy                | 1    | ISSUES OPEN        | SELECTIVE EXPANSION; spec loop 7→8→8.5/10, 36 findings all amended; 4 gate decisions open                                                                              |
| Design Review  | `/plan-design-review` (via /autoplan) | UI/UX gaps                      | 1    | CLEAR (PLAN)       | score 6.5/10 → 8/10; 10 decisions made; all passes 8+                                                                                                                  |
| DX Review      | `/plan-devex-review` (via /autoplan)  | Developer experience gaps       | 1    | CLEAR (PLAN)       | score 6/10 → 7/10; 17 findings amended (7 CAP6); TTHW ~5→~3 min                                                                                                        |
| Eng Review     | `/plan-eng-review` (via /autoplan)    | Architecture & tests (required) | 1    | ISSUES OPEN (PLAN) | FULL_REVIEW; 17 findings (2 critical template-integration flaws) ALL AMENDED during review; 0 unresolved, 0 critical gaps remaining; 100% path coverage post-amendment |
| Outside Review | codex (all four phases)               | Independent 2nd opinion         | 4    | UNAVAILABLE        | Model policy blocked custom endpoint in every phase; Claude subagents single-model coverage throughout                                                                 |

- **OUTSIDE COVERAGE:** provider codex, phases ceo+design+dx+eng, UNAVAILABLE — model policy (`custom_provider_model_not_tier`, rechecked at every phase); no Codex call made; no clean-review credit. Native Claude subagents completed all four phases (single-model). Repair: `GSTACK_CODEX_MODEL=<model>` or `gstack-config set plan_review_tier host`.
- **VERDICT:** DESIGN + DX CLEARED; CEO and ENG ISSUES OPEN with all findings amended into the plan (verified against plan text; 0 unresolved in-phase decisions) — ready to implement, with 4 taste/strategy decisions queued for the Phase 4 gate.

**UNRESOLVED DECISIONS:**

- Publisher/ownership strategy before publishing (personal `akundu` vs. upstream contribution)
- Client registration as v1.1 TODOS priority (user-declined for v1; CEO voice recommends as adoption lever)
- Upstream-contribution posture (offer to stacklok/toolhive after Task 14 smoke test)
- Codex model-policy repair for outside coverage in future reviews (optional)
