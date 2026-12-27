# B2 · Backend bulk start

> **GH issue:** [#11](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/11) · **Wave:** 1 Build · **Journey step:** Act
> **Depends on:** B2-01 spike, E0 · **Unblocks:** F2

## Outcome

Bulk start resolves with independent per-item outcomes, so a partial
failure never blocks the remaining servers.

## Definition of Done

Per [`../definition-of-ready.md`](../definition-of-ready.md) (epic level).
Additionally: partial-failure behavior is covered by tests, and the
response shape matches what E0-03 put in the contract.

## Scope

- RPC method plus backend implementation over ToolHive's bulk endpoint
  (`POST /api/v1beta/workloads/restart`, verified present on thv v0.80.0).
- Per-item results: accepted or failed with reason — **shape decided by
  the B2-01 spike**, which answers whether the bulk endpoint returns
  per-item outcomes or a single aggregate. If aggregate, B2 issues
  per-item calls and composes outcomes itself.
- Start maps to restart (ToolHive has no separate start endpoint).
- Tests including partial failure and connection loss mid-batch.

## Invariants

- An accepted request does not prove authentication or health.
- Bulk **start only** — no bulk stop/delete.
- Each item's outcome is independent; one failure must not abort others.

## Negative constraints

- Does NOT add a bulk confirmation step (the frontend preview dialog owns
  confirmation).
- Does NOT change single-item start/stop/restart behavior.

## Stories

| ID | Type | Title | Depends on |
|---|---|---|---|
| [B2-01](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/23) | spike | Probe the bulk restart endpoint's request/response contract | — |
| B2-02 | story | Bulk-start RPC with per-item outcomes | B2-01, E0-03 |
| B2-03 | story | Partial-failure and timeout tests | B2-02 |

## References

- B2-01 spike findings
- [`../../../../superpowers/specs/2026-12-27-toolhive-bulk-start-design.md`](../../../../superpowers/specs/2026-12-27-toolhive-bulk-start-design.md)
