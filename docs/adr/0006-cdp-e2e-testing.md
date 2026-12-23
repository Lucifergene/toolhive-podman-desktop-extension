# ADR 0006: CDP-driven end-to-end testing

## Status

Accepted — 2026-12-22

## Context

Podman Desktop is Electron, so it accepts `--remote-debugging-port`, but
extension webviews render in their own Electron `<webview>` — a CDP target
of type `webview`. Playwright's `connectOverCDP` only exposes `page`
targets, so the extension UI is invisible to Playwright proper. E2E runs
must also be safe around the user's real workloads: they may create and
delete containers on a machine with existing data.

## Decision

- **Drive the webview directly over CDP** with a small in-tree helper
  (`e2e/cdp.mjs`) instead of Playwright: it finds the `webview` target,
  opens the panel by clicking the nav entry in the host `page` target first
  (the webview target doesn't exist until the panel has been opened), and
  evaluates expressions inside the webview.
- **Two launch modes:** `e2e/start-dev.sh` relaunches with
  `--extension-folder` (source-loaded) for development;
  `e2e/start-remote.sh` relaunches with CDP only, for testing against the
  OCI-installed extension — the remote runner refuses source/dev-mode
  installs. Never reload the webview in place (it breaks the API bridge);
  always relaunch.
- **Ownership-scoped cleanup:** every test generates a unique run token and
  workload names, checks for exact-name collisions *before* opening the
  create form, tracks only names it submitted, and deletes only those —
  cleanup runs in `finally`, a cleanup failure fails the run, and a
  stop-timeout retries deletion only after the workload is visibly
  `stopped`.
- The optional smoke create follows the same rules; test workloads use no
  secrets, volumes, env exceptions, or host mounts.

## Consequences

- A bespoke ~200-line CDP driver is maintained in-tree instead of a
  framework dependency; the host window remains drivable by Playwright if
  ever needed.
- E2E runs are repeatable against both source and published installs, and
  provably cannot delete workloads they did not create.
- Timing realities (image pulls taking minutes, machine startup after
  Desktop restart) are handled by explicit waits and bounded timeouts
  rather than sleeps.
