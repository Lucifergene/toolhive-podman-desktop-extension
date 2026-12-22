# Remote Extension Creation E2E Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a repeatable remote-OCI end-to-end test for custom-image and registry-based ToolHive workload creation.

**Architecture:** Reuse `e2e/cdp.mjs` to drive the Podman Desktop extension webview directly. Add a source-free Desktop launcher and a test runner that checks remote-install provenance, executes both UI paths, polls for Running, and cleans only names it generated. Document the remote install prerequisite and one-command test invocation.

**Tech Stack:** Node.js ESM, Chrome DevTools Protocol, Podman Desktop, ToolHive REST-backed UI.

**Spec:** `docs/superpowers/specs/2026-12-22-remote-extension-e2e-design.md`

## Global Constraints

- Use the remote OCI-installed extension; do not launch with `--extension-folder`.
- Create through the UI in both cases; do not substitute direct REST or Podman creation.
- Use unique run-specific workload names and delete only workloads created by this test run.
- Use the simple public `server-memory` MCP image; do not configure secrets or host mounts.
- Keep the existing direct-CDP webview control pattern because Electron webview targets are not exposed by Playwright's CDP connection.

## Review Focus

- Missing CDP service: fail before any UI mutation; the runner's startup precondition check covers it.
- Source/dev-mode extension still loaded: fail before workload creation; inspect the host Extensions page and reject development-mode provenance.
- Name collision or pre-existing workload: fail before submit; check exact generated names against the live workload list.
- Registry entry absent or non-runnable: fail the registry case without submitting a different server; cleanup remains scoped to submitted names.
- Create timeout or partial failure: report the case failure and run bounded cleanup for any workload submitted by this run.

---

### Task 1: Source-free remote Podman Desktop launcher

**Files:**
- Create: `e2e/start-remote.sh`
- Modify: `docs/DEVELOPMENT.md`

**Interfaces:**
- Produces: `bash e2e/start-remote.sh` quits and relaunches Podman Desktop with `--remote-debugging-port` only, waits for CDP, and then waits for a responsive Podman API (starting the existing machine if it is stopped). It must not pass `--extension-folder`.

- [x] Add the launcher mirroring the existing safe Podman readiness and CDP wait from `e2e/start-dev.sh`, omitting all source-extension arguments.
- [x] Run shell syntax validation, restart Desktop through the launcher, and confirm the process has no `--extension-folder`, CDP is ready, and `podman ps` succeeds after restart.
- [x] Document when to use the remote launcher versus `start-dev.sh`.

### Task 2: Two-path creation and cleanup runner

**Files:**
- Create: `e2e/create-workloads.mjs`
- Create: `e2e/create-workloads-utils.mjs`
- Test: `e2e/create-workloads.spec.mjs`
- Reuse: `e2e/cdp.mjs`

**Interfaces:**
- Consumes: `openPanel(name)`, `findWebview(titleRe)`, and `Session` from `e2e/cdp.mjs`.
- Produces: `needsStoppedDeleteRetry(row)` from `e2e/create-workloads-utils.mjs` and a Node runner that checks remote provenance and backend reachability, then executes `custom-image` and `registry` cases with unique names, five-minute create timeouts, Running assertions, and finally-block cleanup limited to submitted names.

- [x] Write a `node:test` regression case proving a delete retry is allowed only when the UI reports both `stopped` and the explicit “did not reach stopped” timeout; run it to verify RED before implementing the helper.
- [x] Implement `needsStoppedDeleteRetry(row)` and use it to retry a second delete only after the workload is confirmed stopped; never retry while Running or for other errors.
- [x] Implement UI helpers for safe input value changes, case reporting, workload row polling, exact-name collision checks, and two-step deletion.
- [x] Implement the custom path using the manual image form with `ghcr.io/stacklok/dockyard/npx/server-memory:2026.8.31` and a unique test name.
- [x] Implement the registry path by filtering/selecting the Memory Registry entry, changing the prefilled name to a unique test name, and submitting through the dialog.
- [x] Verify each submitted name reaches Running and is deleted; when the stop deadline expires after an issued stop, wait for Stopped and retry exact-name deletion; report other cleanup failures without touching unrelated workloads.
- [x] Run `node --check e2e/create-workloads.mjs` and `bash -n e2e/start-remote.sh`.

### Task 3: Test command and operator instructions

**Files:**
- Modify: `package.json`
- Modify: `docs/DEVELOPMENT.md`

**Interfaces:**
- Produces: `npm run test:e2e:create` runs both creation cases against a running, remote-installed extension on `PD_CDP_PORT` (default `9222`).

- [x] Add the npm script and document that the OCI extension must be installed before running the E2E command.
- [x] Run the script against Podman Desktop after source-free restart and remote OCI installation; capture each case result and verify cleanup.
- [x] Run lint, format, typecheck, unit tests, and build; fix any findings with regression coverage where app behavior changes.

### Task 4: Publish the tested changes for review

**Files:**
- Commit the plan/spec, launcher, runner, command, docs, and any verified fixes.

**Interfaces:**
- Produces: pushed branch and pull request against `main`, with CI and test evidence in its description.

- [ ] Verify the complete diff and ensure no preserved/unrelated files are included.
- [ ] Push the feature branch and create a PR after the local remote-extension E2E and project checks pass.
- [ ] Re-run the same E2E pair against the remote artifact only when a new remote artifact containing the candidate changes has been published; record its version/digest and do not substitute the source extension.
