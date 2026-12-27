# B3-01 · Spike: probe thv v0.80 for edit, groups and remote-auth endpoints

> **GH issue:** [#24](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/24) · **Wave:** 0 Foundation · **Epic:** [B3](../epics/B3-backend-edit-groups-remote-auth.md) · **Type:** spike
> **Depends on:** — · **Unblocks:** E0-03, B3-02, B3-03, B3-04, B3-05, F5-*, F6-*

## User value

As the implementer of the Maintain journey step, I want a verified
inventory of what ToolHive v0.80's API actually supports for editing,
groups and remote authentication, so the UI ships real controls only where
the backend can honor them.

## Acceptance criteria

- [ ] AC1: **Workload edit** — candidate endpoints (e.g. `PUT`/`PATCH`
  `/api/v1beta/workloads/{name}` and equivalents) are enumerated from
  upstream source and probed live; each existing endpoint's payload,
  editable fields, and post-edit semantics (restart required? running
  allowed?) are recorded.
- [ ] AC2: **Groups** — group list/create/delete and workload
  group-assignment endpoints are enumerated and probed; payloads recorded.
- [ ] AC3: **Remote auth** — remote registry/server authentication
  endpoints (status probes, re-authentication triggers) are enumerated and
  probed; payloads recorded, including how auth states map to workload
  `status`/`status_context` values the UI already shows.
- [ ] AC4: A capability decision matrix is recorded per surface:
  supported (with version floor) / partially supported / unsupported
  (gate off), each with evidence.
- [ ] AC5: Findings are referenced by E0-03 (contract methods), B3-02
  (gates), and the F5/F6 story files.

## File ownership

- Create: `docs/research/2026-12-27-thv-edit-groups-remote-auth-spike.md`
- No production code changes.

## Negative constraints

- Does NOT implement any backend surface in this spike.
- Does NOT invent endpoints; absence is a valid, recorded result.

## Invariants

- Secrets handling rules (store references, no raw values across RPC)
  constrain any edit payload design.

## Design reference

- [`../../../../research/2026-12-27-studio-parity-and-podman-integration.md`](../../../../research/2026-12-27-studio-parity-and-podman-integration.md)
- `packages/shared/src/types.ts` `ToolHiveCapabilities` gating pattern

## Verification

- Findings document answers all five ACs with evidence and is reviewed by
  the human before E0-03 finalizes the contract methods.
