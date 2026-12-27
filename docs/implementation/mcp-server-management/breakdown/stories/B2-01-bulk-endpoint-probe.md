# B2-01 · Spike: probe the bulk restart endpoint's request/response contract

> **GH issue:** [#23](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/23) · **Wave:** 0 Foundation · **Epic:** [B2](../epics/B2-backend-bulk-start.md) · **Type:** spike
> **Depends on:** — · **Unblocks:** E0-03, B2-02

## User value

As the implementer of bulk start, I want the endpoint's exact contract, so
per-item outcomes are designed from facts instead of the assumption that
the bulk endpoint returns them.

## Acceptance criteria

- [ ] AC1: `POST /api/v1beta/workloads/restart` request shape is captured
  against a running thv v0.80.0 — payload structure (names array?
  single object?) and required fields, from live probe and/or upstream
  source.
- [ ] AC2: The response shape is recorded and answers definitively:
  per-item outcomes or a single aggregate? HTTP status codes for full
  success, partial failure, and total failure are each recorded.
- [ ] AC3: Behavior with mixed valid/invalid workload names is recorded
  (does one invalid name fail the batch?).
- [ ] AC4: A decision is recorded and referenced by E0-03 and B2-02: use
  the bulk endpoint with a per-item outcome mapping, or issue per-item
  restart calls and compose outcomes in `api-impl`.

## File ownership

- Create: `docs/research/2026-12-27-thv-bulk-restart-spike.md`
- No production code changes.

## Negative constraints

- Does NOT implement the RPC in this spike.
- Does NOT rely on the earlier secondhand claim ("bulk endpoint exists")
  without a live or source-verified payload.

## Invariants

- Stop/restart semantics (202 Accepted, empty body, "issued not done")
  remain governed by the existing `CONTRACTS` constants; deviations found
  by this spike must update them with provenance.

## Design reference

- `packages/shared/src/types.ts` `CONTRACTS`
- Bulk-start spec: [`../../../../superpowers/specs/2026-12-27-toolhive-bulk-start-design.md`](../../../../superpowers/specs/2026-12-27-toolhive-bulk-start-design.md)

## Verification

- Findings document answers all four ACs with quoted payloads/statuses
  and is reviewed by the human before B2-02 starts.
