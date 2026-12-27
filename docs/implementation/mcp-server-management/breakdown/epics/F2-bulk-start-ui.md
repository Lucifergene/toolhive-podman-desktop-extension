# F2 · Bulk start UI

> **GH issue:** [#13](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/13) · **Wave:** 1 Build · **Journey step:** Act
> **Depends on:** F1, B2 · **Unblocks:** —

## Outcome

A bulk-start preview dialog that shows what will be started, asks once,
and reports independent per-item outcomes afterwards.

## Definition of Done

Per [`../definition-of-ready.md`](../definition-of-ready.md) (epic level).
Additionally: the flow works end-to-end against the mock client, including
mixed accepted/failed outcomes.

## Scope

- Preview (eligible vs skipped with reasons), confirm, and results UI
  driven by F1's selection state.
- Calls the B2 bulk-start RPC.
- Eligibility: every selected workload except Running/Starting, including
  local/remote Unhealthy and Unauthenticated.

## Invariants

- Bulk start only; selection of ineligible rows is skipped, never blocked.
- An accepted request does not prove authentication or health; results
  state this.
- One confirmation only — no second confirmation dialog.

## Negative constraints

- Does NOT add bulk stop/delete UI.
- Does NOT modify the table's selection logic (owned by F1).

## Stories

| ID | Type | Title | Depends on |
|---|---|---|---|
| F2-01 | story | Preview dialog with eligibility breakdown | F1-03, B2-02 |
| F2-02 | story | Execute + per-item results view | F2-01 |
| F2-03 | story | End-to-end tests via mock client incl. partial failure | F2-02 |

## References

- Locked mockup bulk-start flow
- Bulk-start spec: [`../../../../superpowers/specs/2026-12-27-toolhive-bulk-start-design.md`](../../../../superpowers/specs/2026-12-27-toolhive-bulk-start-design.md)
