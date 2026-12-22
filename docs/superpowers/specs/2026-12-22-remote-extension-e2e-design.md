# Remote Extension Creation E2E Design

## Goal

Make the two ToolHive server-creation paths repeatable against the OCI-installed Podman Desktop extension: manual custom-image creation and direct creation from the ToolHive registry.

## Scope

- Use the existing direct CDP helper for the extension webview; Playwright's CDP connection does not expose Electron webview targets.
- Require Podman Desktop with the ToolHive extension installed from OCI, not a source-loaded `--extension-folder` session.
- After a Desktop restart, wait for the Podman API to answer before treating the environment as ready; the machine can still be starting after CDP is available.
- Create one uniquely named, no-secret, no-volume `server-memory` workload through the manual-image form and another through the Registry page's Run action.
- Verify each appears as Running, then delete only the uniquely named workload created by that test run.
- Fail before mutation if the CDP host, extension, backend, or remote-install provenance check is missing.
- Keep test workload names isolated from existing workloads; never delete unrelated workloads.

## Runtime Assumptions

- Podman Desktop is already open with remote debugging enabled (default port `9222`).
- Podman and ToolHive are available and the ToolHive REST API can pull the registry image.
- Registry entry `Memory` resolves to the public image `ghcr.io/stacklok/dockyard/npx/server-memory:2026.8.31` at the time this spec was written. The registry path uses the current Registry response rather than hard-coding that image; the custom path uses this known simple image.
- Image pulls can take several minutes; workload creation has a five-minute default timeout.

## Safety and Cleanup

- Generate a unique run token and separate names for both cases.
- Check for an exact-name collision before opening the create form.
- Track only names submitted by this process; cleanup is restricted to that set.
- Attempt cleanup in `finally`, including after assertion failures. A cleanup failure is reported as a test failure and never broadens deletion scope.
- If the UI reports that stop timed out after issuing stop, retry deletion only after the same workload is visibly `stopped`; never retry while it remains active or if the timeout condition is absent.
- Do not use host mounts, secrets, custom environment variables, or network exceptions.

## Acceptance Criteria

1. The test runner rejects a missing CDP host, a missing ToolHive panel, an unreachable extension backend, or a source/dev-mode extension before creating workloads.
2. The custom path enters image and unique name in the manual form, submits through the UI, observes Running, and deletes its workload.
3. The registry path selects a real Registry entry's Run button, changes only the generated name, submits through the UI, observes Running, and deletes its workload.
4. Both cases report independent PASS/FAIL results and the process exits non-zero if either case or cleanup fails.
5. A single documented npm command runs both cases against an already-installed remote extension.
6. The source-free launcher waits for both CDP and a responsive Podman API after restarting Podman Desktop.
7. A delayed stop that reaches `stopped` after the first delete timeout is cleaned up by an exact-name retry; other states remain failures.
