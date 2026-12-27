# E0 · Shared contract & fixtures

> **GH issue:** [#9](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/9) · **Wave:** 0 Foundation · **Journey step:** underpins all
> **Depends on:** spikes B2-01, B3-01, F3-01 · **Unblocks:** B1, B2, B3, F1, F3, F5, F6

## Outcome

A richer typed contract and a fixture-backed mock client that let frontend
and backend stories proceed in parallel against the same interface. This
epic blocks everything else and is not parallelized.

## Definition of Done

Per [`../definition-of-ready.md`](../definition-of-ready.md) (epic level).
Additionally: the contract compiles, every new type has unit tests, and the
mock client serves the mockup's illustrative states so F-epic stories can
be built against them without a live ToolHive.

## Scope

- Extend the workload model in `packages/shared`: `remote`, status
  context, transport type, proxy mode, `started_at`, labels/tools where
  the E0-01 spike confirms them.
- Status taxonomy: All · Running · Starting/stopping · Stopped ·
  Needs attention, with the attention classes from the strategy.
- New RPC methods the redesign needs: bulk start with per-item outcomes
  (shape decided by B2-01: fan out per-name restarts, compose outcomes in
  `api-impl`), workload edit / groups / remote auth (shape decided by
  B3-01). Registry **collections are dropped** — F3-01 proved the data
  unreachable at v0.80.0; extend the existing `listRegistry` projection
  with real fields (`tier`, `status`, `tags`, `metadata`) instead.
- Fixture-backed mock API client under `packages/frontend/src/api/` so the
  frontend runs without the backend.
- Unit tests in `packages/shared`.

## Invariants

- Every existing `ToolHiveApi` method keeps its current signature; changes
  are additive.
- `CONTRACTS` provenance comments keep recording how each reverse-engineered
  field was verified.
- RPC methods must resolve well inside the MessageProxy 10s timeout;
  long operations stay kick-off + poll.

## Negative constraints

- Does NOT change backend REST behavior.
- Does NOT rework Svelte routes/components beyond the mock client.
- Does NOT add surfaces for deferred items (upgrade).

## Stories

| ID | Type | Title | Depends on |
|---|---|---|---|
| [E0-01](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/22) | spike | Verify upstream workload payload shape against live thv v0.80 | — |
| E0-02 | story | Extend workload & status types in `packages/shared` | E0-01, B2-01, B3-01, F3-01 |
| E0-03 | story | Add new RPC methods to `ToolHiveApi` (bulk start, edit, groups, remote auth) | E0-02 |
| E0-04 | story | Fixture-backed mock API client for the frontend | E0-02, E0-03 |
| E0-05 | story | Mockup-state fixtures (lifecycle + attention examples from the locked mockup) | E0-04 |

*Story detail files land in [`../stories/`](../stories/) as they are written;
the table above is the planned set.*

## References

- [`../../../../superpowers/specs/2026-12-27-toolhive-server-status-search-design.md`](../../../../superpowers/specs/2026-12-27-toolhive-server-status-search-design.md)
- [`../../../../superpowers/specs/2026-12-27-toolhive-bulk-start-design.md`](../../../../superpowers/specs/2026-12-27-toolhive-bulk-start-design.md)
- [`../../../../research/2026-12-27-studio-parity-and-podman-integration.md`](../../../../research/2026-12-27-studio-parity-and-podman-integration.md)
