# ToolHive bulk start design

## Intent

Let users quickly start several selected MCP server workloads from the MCP
Servers list without adding lifecycle buttons to every row.

## Proposed design

- Place **Start selected (N)** beside **Add server**. `N` is the count of
  selected workloads eligible for a start request. Disable the button when that
  count is zero.
- Match the current single-row **Start** eligibility: a selected workload is
  eligible unless its state is **Running** or **Starting**. This includes
  **Stopped**, **Unhealthy**, and **Unauthenticated** workloads, including
  remote workloads.
- Selection already clears when search/status/group filters change, so bulk
  start operates only on the user's current visible selection.
- Start eligible workloads independently using the existing per-workload
  ToolHive API. There is no bulk-start endpoint. One failure must not cancel
  other selected start requests. Do not mutate Podman containers directly.
- Show progress and a partial-success summary. Keep refreshed workload status
  authoritative; a successful request does not mean the MCP server is healthy.
  In particular, an **Unauthenticated** workload may remain unauthenticated
  after the restart/retry request and must not be shown as running/healthy merely
  because the request was accepted.
- Add no bulk stop/delete actions and no confirmation dialog: selection is the
  user's explicit intent for this non-destructive action. *(Clarified during S1
  implementation: this means no SECOND dialog — the F2 preview dialog is the
  single confirmation, per the F2 epic's "asks once" invariant.)*

## Approaches considered

1. Start only explicitly **Stopped** local workloads. Rejected because it
   diverges from the existing row-level Start behavior and excludes attention
   states that can be retried.
2. Match row-level Start eligibility and independently request starts for all
   selected non-active workloads; skip **Running**/**Starting**. Selected to
   preserve existing semantics, include useful retry states, and report partial
   failures without coupling workloads.
3. Restart every selected workload, including **Running**/**Starting**.
   Rejected because users asked to start selected servers, not interrupt active
   servers.

## Scope and constraints

- This design is for the saved UI mockup first; production implementation waits
  until the mockup is approved.
- **Unauthenticated** workloads are included as retry attempts, not treated as
  successfully authenticated by the operation.
- No client management, bulk stop/delete, or direct container-engine actions.

## Open implementation detail

Use the existing ToolHive `startWorkload(name)` RPC per workload. The backend
currently maps it to ToolHive's restart endpoint (`start === restart`); show
request outcomes separately from the asynchronously refreshed MCP status.
