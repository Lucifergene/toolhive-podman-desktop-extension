# B1 · Backend workload metadata projection

> **GH issue:** [#10](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/10) · **Wave:** 1 Build · **Journey steps:** Monitor, Understand
> **Depends on:** E0 · **Unblocks:** F4

## Outcome

The backend projects ToolHive's richer workload metadata (remote, status
context, transport type, proxy mode, labels, tools, started_at) through to
the webview, so the UI shows exact backend status instead of inferring it.

## Definition of Done

Per [`../definition-of-ready.md`](../definition-of-ready.md) (epic level).
Additionally: projection is proven against fixture payloads shaped like
real ToolHive v0.80 responses.

## Scope

- `packages/backend/src/toolhive-rest-client.ts`: carry upstream list
  fields through `?all=true` instead of discarding them.
- Map raw upstream fields onto the shared contract from E0.
- Tests against fixture payloads.

## Invariants

- `?all=true` remains on the list call, or stopped workloads vanish.
- Individual `/status` is still the status-only endpoint; do not fetch it
  for list rendering.
- Timeouts and typed errors (`ToolHiveApiError`,
  `ToolHiveConnectionError`) behavior unchanged.

## Negative constraints

- Does NOT infer auth or health client-side; passes through what ToolHive
  reports.
- Does NOT change create/stop/restart/delete request shapes.

## Stories

| ID | Type | Title | Depends on |
|---|---|---|---|
| B1-01 | story | Project workload list fields through the REST client | E0-02 |
| B1-02 | story | Fixture tests for all lifecycle/attention payload shapes | B1-01 |

## References

- E0-01 spike findings (live payload shape): [`2026-12-27-thv-workload-payload-spike.md`](../../../../research/2026-12-27-thv-workload-payload-spike.md)
- [`../../../../research/2026-12-27-studio-parity-and-podman-integration.md`](../../../../research/2026-12-27-studio-parity-and-podman-integration.md)
