# Runtime-detection recovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the activation-time race where `thv serve` can fail with "no container runtime available" because the Podman machine is still coming back up after a Podman Desktop restart, and replace raw stderr with actionable recovery guidance in the UI for whatever failure remains.

**Architecture:** `ServerManager` gains a bounded, injectable-timing retry loop around its existing single spawn attempt, triggered only when the child's stderr matches the known ToolHive "no container runtime available" message. Exhausting the budget reclassifies the failure as a new `reason: 'runtime-unavailable'`. The frontend (`Workloads.svelte`, `Settings.svelte`) renders a specific checklist when that reason is present, instead of (or in addition to, de-emphasized) the raw error text. `e2e/smoke.mjs` is repaired to match the current UI and to actually detect a down backend.

**Tech Stack:** TypeScript (backend/shared), Svelte 5 (frontend), Vitest, existing CDP-based e2e harness.

**Spec:** `docs/superpowers/specs/2026-12-22-runtime-recovery-design.md`

## Global Constraints

- Retry budget default: ~20 seconds total (spec: "Decided details → Retry budget").
- Frontend startup observation is bounded at 60 seconds and tolerates two consecutive status-RPC failures; both Workloads and Settings must clear stale `starting` state when recovery stops (spec: "Decided details → Frontend observation").
- Retryable detection is by matching the literal ToolHive stderr text `no container runtime available` (case-insensitive), never by exit code alone (spec: "Decided details → Retryable detection").
- New `ServerInfo.reason` value: `'runtime-unavailable'`, set only once the retry budget is exhausted and the stderr still matches (spec: "Decided details → New ServerInfo.reason value").
- `ensureServer()` must keep its current external shape (same return type, same in-flight dedupe, same notification plumbing in `extension.ts`); only how long an attempt can take internally changes (spec: "Constraints").
- Retry timing (budget + delay) must be constructor-injectable the same way `pollIntervalMs`/`healthTimeoutMs` already are, so tests stay fast and deterministic (spec: "Constraints").
- UI copy for `reason === 'runtime-unavailable'`, verbatim (spec: "Decided details → UI copy"):
  - Heading: "ToolHive can't reach a container runtime"
  - Steps: "Open Podman Desktop's Resources tab and confirm the Podman machine shows \"Running\"."; "If you just started Podman Desktop or restarted the machine, wait a few seconds — it can take a moment to become reachable."; "Click Start server below to retry."
  - Raw `lastError` still rendered below, de-emphasized.

## Review Focus

- A spawn failure whose stderr does **not** mention the container runtime (e.g. a corrupt binary, a bind-address conflict) must fail immediately with `reason: 'spawn-failed'`, not be silently delayed up to 20s by the new retry loop — covered in Task 2.
- A socket already occupied by a live-but-unhealthy server (`reason: 'unhealthy'`) must still fail immediately with zero retry delay, exactly as today — covered in Task 2 (existing test must keep passing unmodified).
- `connectOnly` mode and `manual: true` starts must still behave exactly as today (no spawn attempt in connect-only unless manual) — the retry loop sits entirely inside the existing spawn path and must not run when `doEnsure` never reaches it — covered by keeping all existing `server-manager.spec.ts` tests green.
- The UI must not show the new checklist for `reason: 'spawn-failed'`/`'spawn-timeout'`/`'no-binary'`/`'unhealthy'` — only for `'runtime-unavailable'` — covered in Tasks 3 and 4.
- `e2e/smoke.mjs`'s "backend reachable" check must actually fail (not false-positive) against both known down-backend renderings: the Workloads "no-server" empty state and the Registry/ErrorBanner "Cannot reach ToolHive" alert — covered in Task 5.

---

### Task 1: Shared type — add `runtime-unavailable` reason

**Files:**
- Modify: `packages/shared/src/types.ts`

**Interfaces:**
- Produces: `ServerInfo.reason` widened to include `'runtime-unavailable'`, consumed by Task 2 (backend) and Tasks 3-4 (frontend).

- [x] **Step 1: Widen the type**

In `packages/shared/src/types.ts`, change:

```ts
reason?: 'no-binary' | 'spawn-failed' | 'spawn-timeout' | 'lock-race' | 'unhealthy';
```

to add `'runtime-unavailable'` to the union.

- [x] **Step 2: Typecheck**

Run: `npx tsc --noEmit -p packages/shared/tsconfig.json`
Expected: exit 0 (no consumers break — the field is optional and the union only grew).

- [x] **Step 3: Commit**

```bash
git add packages/shared/src/types.ts
git commit -m "add runtime-unavailable ServerInfo reason"
```

---

### Task 2: Backend — bounded retry around a transient runtime-unavailable spawn failure

**Files:**
- Modify: `packages/backend/src/server-manager.ts`
- Test: `packages/backend/src/server-manager.spec.ts`

**Interfaces:**
- Consumes: `ServerInfo.reason` from Task 1.
- Produces: `ServerManagerOptions.runtimeRetryBudgetMs?: number` (default `20_000`) and `ServerManagerOptions.runtimeRetryDelayMs?: number` (default `500`) — new constructor-injectable test seams, same pattern as `pollIntervalMs`/`healthTimeoutMs`. No change to `ensureServer()`'s public signature or return type.

- [x] **Step 1: Write the failing tests**

Add to `packages/backend/src/server-manager.spec.ts` (alongside the existing `spawn failure sets lastError` test):

```ts
test('auto-retries a transient container-runtime-unavailable failure and recovers', async () => {
  let calls = 0;
  const spawnFn = vi.fn((_cmd: string, args: string[], opts: object) => {
    calls++;
    const env = calls === 1 ? { FAKE_EXIT: '1', FAKE_STDERR: 'no container runtime available\n' } : {};
    const c = spawn(process.execPath, [script, ...args], { ...opts, env: { ...process.env, ...env } } as object);
    children.push(c);
    return c;
  });
  const m = new ServerManager({
    storageDir: tmp,
    socketPath: sockPath,
    connectOnly: false,
    spawnFn,
    pollIntervalMs: 50,
    healthTimeoutMs: 5000,
    runtimeRetryBudgetMs: 5000,
    runtimeRetryDelayMs: 20,
  });
  const info = await m.ensureServer();
  expect(info.mode).toBe('spawned');
  expect(calls).toBe(2);
  await m.shutdown();
});

test('gives up as runtime-unavailable once the retry budget is exhausted', async () => {
  const spawnFn = realSpawn({ FAKE_EXIT: '1', FAKE_STDERR: 'no container runtime available\n' });
  const m = new ServerManager({
    storageDir: tmp,
    socketPath: sockPath,
    connectOnly: false,
    spawnFn,
    pollIntervalMs: 50,
    healthTimeoutMs: 5000,
    runtimeRetryBudgetMs: 120,
    runtimeRetryDelayMs: 20,
  });
  const info = await m.ensureServer();
  expect(info.mode).toBe('none');
  expect(info.reason).toBe('runtime-unavailable');
  expect(info.lastError).toMatch(/no container runtime available/i);
  expect(spawnFn.mock.calls.length).toBeGreaterThan(1);
});

test('does not retry a spawn failure unrelated to the container runtime', async () => {
  const spawnFn = realSpawn({ FAKE_EXIT: '3', FAKE_STDERR: 'MARKER_LINE\n' });
  const m = new ServerManager({
    storageDir: tmp,
    socketPath: sockPath,
    connectOnly: false,
    spawnFn,
    pollIntervalMs: 50,
    healthTimeoutMs: 5000,
    runtimeRetryBudgetMs: 5000,
    runtimeRetryDelayMs: 20,
  });
  const info = await m.ensureServer();
  expect(info.mode).toBe('none');
  expect(info.reason).toBe('spawn-failed');
  expect(spawnFn).toHaveBeenCalledTimes(1);
});
```

- [x] **Step 2: Run tests to verify they fail**

Run: `npx vitest run --config packages/backend/vitest.config.js packages/backend/src/server-manager.spec.ts -t "runtime"`
Expected: FAIL (`runtime-unavailable` is never produced yet; retry never happens; `runtimeRetryBudgetMs`/`runtimeRetryDelayMs` are unused/untyped options).

- [x] **Step 3: Implement the retry loop in `packages/backend/src/server-manager.ts`**

- Add a module-level constant: `const RUNTIME_UNAVAILABLE_PATTERN = /no container runtime available/i;` and `const RUNTIME_RETRY_MAX_DELAY_MS = 4_000;` near `STALE_ERRNOS`.
- Add to `ServerManagerOptions`: `runtimeRetryBudgetMs?: number;` and `runtimeRetryDelayMs?: number;`.
- Add two private readonly fields initialized in the constructor the same way `pollIntervalMs`/`healthTimeoutMs` are: `this.runtimeRetryBudgetMs = options.runtimeRetryBudgetMs ?? 20_000;` and `this.runtimeRetryDelayMs = options.runtimeRetryDelayMs ?? 500;`.
- Extract the existing body of `doEnsure` from the `probeOwnSocket()` call through the `spawnServer(binary)` call (today's lines ~126-140) into a new private method `attemptSpawnOnce(binary: string): Promise<ServerInfo>` with that exact logic unchanged.
- Add a new private method `spawnWithRuntimeRetry(binary: string): Promise<ServerInfo>` that loops: call `attemptSpawnOnce(binary)`; if the result's `mode !== 'none'`, return it; if the result is not a retryable failure (`info.reason !== 'spawn-failed'` or `!RUNTIME_UNAVAILABLE_PATTERN.test(info.lastError ?? '')`), return it unchanged; otherwise, if the elapsed time since the loop started has reached `this.runtimeRetryBudgetMs`, return `{ ...info, reason: 'runtime-unavailable' }`; otherwise sleep for a capped exponential backoff (`Math.min(this.runtimeRetryDelayMs * 2 ** attemptIndex, RUNTIME_RETRY_MAX_DELAY_MS)`) and loop again, incrementing the attempt counter.
- In `doEnsure`, replace the extracted block with a call to `return this.spawnWithRuntimeRetry(binary);`.

- [x] **Step 4: Run tests to verify they pass**

Run: `npx vitest run --config packages/backend/vitest.config.js packages/backend/src/server-manager.spec.ts`
Expected: PASS, including every pre-existing test in the file unmodified (in particular `spawn failure sets lastError`, `socket of a live server answering 503 is not unlinked`, and `spawn failure retries discovery once`, which must all still pass with zero added delay since none of their stderr matches the runtime-unavailable pattern).

- [x] **Step 5: Typecheck and lint**

Run: `npx tsc --noEmit -p packages/backend/tsconfig.json && npx eslint packages/backend/src/server-manager.ts packages/backend/src/server-manager.spec.ts`
Expected: exit 0.

- [x] **Step 6: Commit**

```bash
git add packages/backend/src/server-manager.ts packages/backend/src/server-manager.spec.ts
git commit -m "retry thv serve on a transient runtime-unavailable failure"
```

---

### Task 3: Frontend — actionable guidance in Workloads.svelte

**Files:**
- Modify: `packages/frontend/src/routes/Workloads.svelte`
- Test: `packages/frontend/src/routes/Workloads.spec.ts`

**Interfaces:**
- Consumes: `serverInfo.reason === 'runtime-unavailable'` (Task 1/2's shared type).

- [x] **Step 1: Write the failing test**

Add to `packages/frontend/src/routes/Workloads.spec.ts`:

```ts
test('runtime-unavailable: shows the recovery checklist, not just raw stderr', async () => {
  api.getServerInfo.mockResolvedValue({
    mode: 'none',
    reason: 'runtime-unavailable',
    lastError: 'thv serve exited 1: no container runtime available',
  });
  await mountWith([]);
  expect(screen.getByText("ToolHive can't reach a container runtime")).toBeInTheDocument();
  expect(screen.getByText(/confirm the Podman machine shows/)).toBeInTheDocument();
  expect(screen.getByText(/thv serve exited 1: no container runtime available/)).toBeInTheDocument();
});

test('a different failure reason does not show the runtime checklist', async () => {
  api.getServerInfo.mockResolvedValue({ mode: 'none', reason: 'spawn-failed', lastError: 'thv serve exited 1: bind' });
  await mountWith([]);
  expect(screen.queryByText("ToolHive can't reach a container runtime")).toBeNull();
  expect(screen.getByText('thv serve exited 1: bind')).toBeInTheDocument();
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest -c packages/frontend/vite.config.js run packages/frontend/src/routes/Workloads.spec.ts -t "runtime-unavailable"`
Expected: FAIL (heading text not found).

- [x] **Step 3: Implement the checklist in the `no-server` block**

In `packages/frontend/src/routes/Workloads.svelte`, inside the `{:else if noServer}` block (the `data-testid="no-server"` card), before the existing `{#if serverInfo?.lastError}` line, add a branch for `serverInfo?.reason === 'runtime-unavailable'` that replaces the generic "ToolHive server is not running" heading with "ToolHive can't reach a container runtime" and renders the three checklist steps from Global Constraints as a list; keep the existing `recover`/"Start server" button and `recoverError` block unchanged below it. Render the existing `serverInfo.lastError` line in both branches (de-emphasized styling, matching the current `text-sm text-[var(--thv-muted)]` class) so the raw detail stays visible.

- [x] **Step 4: Run test to verify it passes**

Run: `npx vitest -c packages/frontend/vite.config.js run packages/frontend/src/routes/Workloads.spec.ts`
Expected: PASS, including all pre-existing tests in the file (in particular `no binary: empty state links to Settings for the thv download` and `recover stops waiting as soon as the attempt fails`, which exercise the same block with other/no `reason` values and must be unaffected).

- [x] **Step 5: Commit**

```bash
git add packages/frontend/src/routes/Workloads.svelte packages/frontend/src/routes/Workloads.spec.ts
git commit -m "show actionable runtime-unavailable guidance on MCP Servers"
```

---

### Task 4: Frontend — actionable guidance in Settings.svelte

**Files:**
- Modify: `packages/frontend/src/routes/Settings.svelte`
- Test: `packages/frontend/src/routes/Settings.spec.ts`

**Interfaces:**
- Consumes: `info.reason === 'runtime-unavailable'` (Task 1/2's shared type).

- [x] **Step 1: Write the failing test**

Add to `packages/frontend/src/routes/Settings.spec.ts`:

```ts
test('runtime-unavailable: shows the recovery checklist alongside the raw error', async () => {
  api.getServerInfo.mockResolvedValue({
    mode: 'none',
    reason: 'runtime-unavailable',
    lastError: 'thv serve exited 1: no container runtime available',
  });
  render(Settings);
  expect(await screen.findByText("ToolHive can't reach a container runtime")).toBeInTheDocument();
  expect(screen.getByText(/confirm the Podman machine shows/)).toBeInTheDocument();
  expect(screen.getByText(/thv serve exited 1: no container runtime available/)).toBeInTheDocument();
});

test('a different failure reason keeps the single-line rendering, no checklist', async () => {
  api.getServerInfo.mockResolvedValue({ mode: 'none', reason: 'spawn-failed', lastError: 'thv serve exited 1: bind' });
  render(Settings);
  expect(await screen.findByText('Server failed to start (spawn-failed): thv serve exited 1: bind')).toBeInTheDocument();
  expect(screen.queryByText("ToolHive can't reach a container runtime")).toBeNull();
});
```

- [x] **Step 2: Run test to verify it fails**

Run: `npx vitest -c packages/frontend/vite.config.js run packages/frontend/src/routes/Settings.spec.ts -t "runtime-unavailable"`
Expected: FAIL (heading text not found).

- [x] **Step 3: Implement the checklist**

In `packages/frontend/src/routes/Settings.svelte`, inside `{:else if info.mode === 'none'}`, replace the existing `{#if info.lastError && !starting}` block's single line with: when `info.reason === 'runtime-unavailable'`, render the "ToolHive can't reach a container runtime" heading and the three checklist steps (same copy as Task 3) above the existing `Server failed to start ({info.reason}): {info.lastError}` line, which stays as the de-emphasized raw detail; when `info.reason` is anything else, keep today's single-line rendering unchanged.

- [x] **Step 4: Run test to verify it passes**

Run: `npx vitest -c packages/frontend/vite.config.js run packages/frontend/src/routes/Settings.spec.ts`
Expected: PASS, including the pre-existing `start stops polling on a fast failure and renders lastError with reason` test (which uses `reason: 'spawn-failed'` and must keep rendering the single-line form).

- [x] **Step 5: Commit**

```bash
git add packages/frontend/src/routes/Settings.svelte packages/frontend/src/routes/Settings.spec.ts
git commit -m "show actionable runtime-unavailable guidance in Settings"
```

---

### Task 5: e2e — repair `smoke.mjs` for the current UI and a real backend-down check

**Files:**
- Modify: `e2e/smoke.mjs`

**Interfaces:**
- None (standalone script; no change to `e2e/cdp.mjs`'s exported `findWebview`/`openPanel`/`Session` interface).

- [x] **Step 1: Fix the stale heading assertion**

Change the `webview rendered` check's regex from `/Workloads/` to `/MCP Servers/` (the route's `<h1>` was renamed; verify against `packages/frontend/src/routes/Workloads.svelte`'s current heading text).

- [x] **Step 2: Fix the false-positive "backend reachable" check**

Replace the substring-regex check with a DOM-based one that actually reflects the two known down-backend renderings (`data-testid="no-server"` in Workloads.svelte, and `ErrorBanner.svelte`'s `role="alert"` card): evaluate `document.querySelector('[data-testid="no-server"]') === null && document.querySelector('[role="alert"]') === null` in the webview and assert it is `true`.

- [x] **Step 3: Fix the Run form image-field selector**

Replace `document.querySelectorAll('input')[1]` (positional, broken by `RunForm.svelte`'s current field ordering) with `document.querySelector('[role="dialog"] input[aria-label="Image"]')`, matching the `aria-label="Image"` attribute already on that field.

- [x] **Step 4: Run the read-only smoke check against the live loaded extension**

Run: `node e2e/smoke.mjs` (extension already loaded per `e2e/start-dev.sh`; backend must be up — confirm with `thv version` / `podman ps` first)
Expected: `All checks passed.` with exit code 0, and the printed workload-row / registry-entry counts match what `thv` actually reports at the time (no mutation: do not pass `--create`).

- [x] **Step 5: Commit**

```bash
git add e2e/smoke.mjs
git commit -m "fix stale smoke assertions: heading, backend-down detection, Run form selector"
```

---

### Task 6: Full verification and live reload

**Files:** none (verification only)

- [x] **Step 1: Run the full check suite**

Run: `npm run lint:check && npm run format:check && npm run svelte:check && npm run typecheck && npm run test && npm run build`
Expected: every command exits 0.

- [x] Add regressions proving Workloads and Settings release a stale `starting` state and expose retry after status-RPC failures (`Workloads.spec.ts`, `Settings.spec.ts`). Both were observed failing before the recovery views cleared the stale marker.
- [x] Bound Workloads and Settings startup observation at 60 seconds; make Settings tolerate two consecutive status-RPC failures and reset the counter after a successful poll.

- [ ] **Step 2: Rebuild and reload the live extension**

Run: `npm run build && bash e2e/start-dev.sh` (relaunches Podman Desktop with the rebuilt source and CDP; per `docs/DEVELOPMENT.md`, `location.reload()` on the webview is not sufficient because it breaks the RPC bridge).

- [ ] **Step 3: Verify the retry fixes the real race, live**

Run: `node e2e/smoke.mjs` once Podman Desktop has relaunched.
Expected: `All checks passed.` — specifically, no manual "Start server" click should be needed even though Podman Desktop was just restarted, because the extension's own auto-retry now absorbs the machine's restart window.

> **Live recovery check deferred:** the candidate recovery UI is not present in the installed OCI `v0.1.0` artifact, and source-loaded testing was not used for the final remote-creation run. Unit regressions and full local checks cover the candidate code; they do not establish live recovery behavior. Do not overwrite `v0.1.0` to close this gap.

- [x] **Step 4: Report final state**

Summarize: lint/format/typecheck/svelte-check/test/build results, the live smoke-check result, and whether the original `no container runtime available` failure reproduced or self-healed on this relaunch.
