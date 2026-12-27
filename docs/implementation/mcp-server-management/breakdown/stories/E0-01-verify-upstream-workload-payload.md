# E0-01 · Spike: verify upstream workload payload shape against live thv v0.80

> **GH issue:** [#22](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/22) · **Wave:** 0 Foundation · **Epic:** [E0](../epics/E0-shared-contract-and-fixtures.md) · **Type:** spike
> **Depends on:** — · **Unblocks:** E0-02, E0-03, B1-01

## User value

As the redesign's implementer, I want the shared contract to encode fields
that ToolHive actually returns, so frontend/backend work never builds
against invented data.

## Acceptance criteria

- [ ] AC1: Against a running `thv` v0.80.0 (baseline commit
  `66e87580bdb6f09567284c303f450b1ac643016f`), a
  `GET /api/v1beta/workloads?all=true` response is captured covering local
  workloads in running/stopped/starting states and at least one remote
  workload.
- [ ] AC2: For each field of interest — `remote`, `status`,
  `status_context`, `transport_type`, `proxy_mode`, `labels`, `tools`,
  `started_at`, `url`, `port`, `group`, `created_at`, `package` — the
  findings record present/absent, exact JSON path, and an example value
  with provenance (live probe or upstream source reference).
- [ ] AC3: Every field the locked mockup assumed that upstream lacks is
  listed as a deviation with the agreed fallback.
- [ ] AC4: The individual `GET /workloads/{name}/status` response shape is
  re-confirmed as status-only.

## File ownership

- Create: `docs/research/2026-12-27-thv-workload-payload-spike.md`
- No production code changes.

## Negative constraints

- Does NOT modify the shared contract in this spike (E0-02 does that).
- Does NOT generalize from Studio's code alone; live probe is the
  authority.

## Invariants

- Findings must quote real payloads, not remembered shapes.

## Design reference

- [`../../../../research/2026-12-27-studio-parity-and-podman-integration.md`](../../../../research/2026-12-27-studio-parity-and-podman-integration.md)
- `packages/shared/src/types.ts` `CONTRACTS` provenance pattern

## Verification

- Findings document exists, answers every AC with quoted payloads, and is
  reviewed by the human before E0-02 starts.
