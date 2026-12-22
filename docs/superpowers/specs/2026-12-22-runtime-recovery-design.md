# Design: runtime-detection recovery and actionable startup diagnostics

Date: 2026-12-22

## Intent and why

Loading the extension from source in Podman Desktop (after a required
relaunch) surfaced a real failure: `thv serve` exits immediately with
`no container runtime available`, even though Podman is running and
`podman ps` works moments later. The failure is user-visible as raw JSON
stderr with no guidance, and the project's e2e smoke check both missed
it and had unrelated stale assertions.

Root cause, confirmed with timestamps (not guessed):

- `activate()` in `packages/backend/src/extension.ts` calls
  `ServerManager.ensureServer()` exactly once at extension load, with no
  retry of the spawn itself.
- Relaunching Podman Desktop (`e2e/start-dev.sh`) can bounce the whole
  Podman machine, including its Docker-compatible API socket.
- `thv serve`'s fatal log line was timestamped `14:03:18`; the machine's
  API socket file (`.../podman-machine-default-api.sock`) was created at
  `14:03:19` — one second later. `thv` probed for a runtime before the
  machine had finished coming back up, found none, and gave up for
  good. Running `thv serve` manually seconds afterward succeeds.

This is a one-shot-spawn-vs-slow-machine-restart race, not a persistent
container runtime problem. A second, separate case is a *genuine*
runtime outage (machine never started, docker socket unreachable), which
today looks identical to the race in the UI: a wall of raw stderr.

## Goals

- The extension recovers automatically from the transient race above,
  without the user having to notice an error and click "Start server".
- When the runtime is genuinely unavailable, the UI shows a specific,
  actionable recovery checklist instead of raw stderr, in both the MCP
  Servers and Settings views.
- `e2e/smoke.mjs` reflects the current UI (heading text, modal-based Run
  form) and no longer reports a false-positive "backend reachable" when
  the backend is actually down.
- New backend unit tests cover: the race (fails fast once, succeeds on
  retry) and a persistent failure (all retries exhausted, correct
  `reason` surfaces).

## Non-goals

- Changing how `thv` itself detects runtimes, or any ToolHive-side fix.
- Building a general-purpose retry framework for every RPC call; this is
  scoped to the activation-time server spawn only.
- Touching the manual "Start server" / connect-only flows beyond adding
  the new failure classification they already branch on (`reason`).

## Anti-goals

- Silently retrying forever and hiding a genuinely broken setup from the
  user — the retry window must have a bound and must still report
  failure with guidance afterward.
- Masking other `spawn-failed` causes (e.g. a corrupt `thv` binary) by
  lumping everything into the new "runtime unavailable" message; the
  classification must be based on matching the known ToolHive error
  text, not "any exit code 1".

## Constraints

- `ServerManager` is already covered by a thorough unit suite
  (`server-manager.spec.ts`) using a fake `thv` script with
  env-injectable exit codes/stderr; the retry logic must be testable the
  same way (no real Podman machine needed in CI).
- `ServerInfo.reason` is a shared, typed enum
  (`packages/shared/src/types.ts`) already branched on by both
  `Workloads.svelte` and `Settings.svelte`; adding a value is additive
  and backward compatible.
- Activation must still return promptly: the panel is created before
  `ensureServer()` resolves (`extension.ts` comment: "Panel first: never
  gated on server availability"). The retry loop runs in the background
  exactly as the current single attempt does today — `ensureServer()`'s
  existing in-flight/notification plumbing does not need to change
  shape, only how long `doEnsure`/`spawnServer` can take before settling.

## Approach (decided: user picked "C")

Both legs, together:

1. **Bounded auto-retry** in `ServerManager` for the specific case of a
   fast `thv serve` exit whose stderr matches the known
   "no container runtime available" message. Retry the spawn with a
   short backoff for up to **~20 seconds total** (matching the existing
   `healthTimeoutMs` default order of magnitude), then give up and
   surface failure as today.
2. **Actionable UI** for whatever failure remains after retries are
   exhausted (or for a `spawn-failed` that isn't the retryable case,
   which fails immediately as today): a short, concrete checklist
   instead of a wall of stderr, in both `Workloads.svelte`'s "no-server"
   state and `Settings.svelte`'s "last-error" block. Raw `lastError`
   stays visible underneath for people who want it, in a collapsed/small
   form — it's the actual signal the message above is built from.

Approaches considered and dropped:

- **Retry-only (A):** silently fixes the race, but a genuinely stopped
  machine still just shows stderr with no path forward for someone who
  doesn't already know what `thv` is.
- **UI-only (B):** simplest, but every single Podman Desktop restart
  that bounces the machine would keep showing a scary error for the
  ~1 second the race takes, before the user clicks "Start server" to
  clear it. Doesn't fix the actual bug, just makes living with it nicer.

## Decided details

- **Retryable detection:** match on the known ToolHive message text
  (`no container runtime available`) in the child's stderr tail, not on
  exit code alone — a corrupt binary or a different fatal error must not
  be silently retried into a 20-second delay before reporting.
- **Retry budget:** total elapsed time across retries capped at **20s**;
  short fixed or lightly-backed-off delay between attempts (e.g. 1s,
  2s, 4s, capped), reusing the existing `pollIntervalMs`/`healthTimeoutMs`
  constructor-injection pattern so tests can keep it fast.
- **Frontend observation:** recovery views may wait up to **60s** for the
  backend's 20s retry attempt, startup discovery, and transient RPC delays.
  They tolerate two consecutive status-RPC failures, reset that count after a
  successful poll, and clear stale `starting` state when either the failure
  limit or observation deadline is reached. The UI then returns an enabled
  retry action instead of polling indefinitely.
- **New `ServerInfo.reason` value:** `'runtime-unavailable'` — set only
  when retries are exhausted and the stderr still matches the known
  message. Keeps `'spawn-failed'` meaning "something else went wrong
  starting thv" and makes the new case distinguishable in the UI without
  string-matching `lastError` client-side.
- **UI copy (both Workloads and Settings), shown when
  `reason === 'runtime-unavailable'`:**
  - Heading: "ToolHive can't reach a container runtime"
  - Steps: (1) Open Podman Desktop's Resources tab and confirm the
    Podman machine shows "Running". (2) If you just started Podman
    Desktop or restarted the machine, wait a few seconds — it can take a
    moment to become reachable. (3) Click **Start server** below to
    retry.
  - Raw `lastError` still rendered below, de-emphasized, for diagnosis.
- **`e2e/smoke.mjs` fixes:** update the heading assertion to `MCP
  Servers`; fix the "backend reachable" check to actually fail when the
  no-server / cannot-reach-ToolHive state is showing instead of just
  checking for a couple of hardcoded substrings; update the Run-form
  check to open `RunForm.svelte`'s modal instead of assuming an inline
  form existed.
- **New test coverage (backend, same fake-`thv`-script pattern as
  existing tests):**
  - a run that exits fast with the exact "no container runtime
    available" stderr once, then succeeds on the next attempt →
    `ensureServer()` resolves `mode: 'spawned'`, no error ever surfaced.
  - a run where every attempt exits with that same message until the 20s
    budget is exhausted → resolves `mode: 'none'`,
    `reason: 'runtime-unavailable'`.
  - an exit with a *different* stderr (e.g. a generic crash) is **not**
    retried and reports `reason: 'spawn-failed'` immediately, as today.
- **New test coverage (frontend):** `Workloads.spec.ts` /
  `Settings.spec.ts` gain cases asserting the checklist copy renders
  when `serverInfo.reason === 'runtime-unavailable'`.

## What's left to the builder

- Exact backoff sequence/jitter within the 20s budget (functionally
  equivalent choices are fine; keep it fast under test injection).
- Precise wording/placement of the de-emphasized raw-error text (e.g.
  a `<details>` disclosure vs. small muted text) — match existing
  `thv-muted` styling conventions already used nearby.
- Whether the retry loop logs intermediate attempts anywhere observable
  (not required, but harmless if it aids future debugging).
