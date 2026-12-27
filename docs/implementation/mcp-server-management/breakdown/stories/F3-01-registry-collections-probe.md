# F3-01 · Spike: verify registry collections support in thv v0.80

> **GH issue:** [#25](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/25) · **Wave:** 0 Foundation · **Epic:** [F3](../epics/F3-registry.md) · **Type:** spike
> **Depends on:** — · **Unblocks:** E0-03, F3-05

## User value

As the implementer of the Registry, I want to know whether "Collections"
in the locked mockup maps to real registry data, so the filter ships real
groupings instead of fake ones.

## Acceptance criteria

- [ ] AC1: The `GET /api/v1beta/registry/default/servers` response (and
  any related registry endpoints) is captured against thv v0.80.0; any
  collection/category/grouping fields are recorded with exact JSON paths
  and example values.
- [ ] AC2: If a collections concept exists, its semantics are recorded
  (how servers are grouped, how a client fetches collection members).
- [ ] AC3: If upstream lacks collections, the decision is recorded: omit
  the Collections filter from v1 and add it to the strategy's *Deferred*
  list — the filter is never faked with client-side guessing.
- [ ] AC4: Findings are referenced by E0-03 (registry types) and F3-05.

## File ownership

- Create: `docs/research/2026-12-27-thv-registry-collections-spike.md`
- No production code changes.

## Negative constraints

- Does NOT implement any registry UI in this spike.
- Does NOT fabricate collections from name heuristics if upstream lacks
  them.

## Invariants

- Existing `listRegistry`/`searchRegistry`/`refreshRegistry` behavior
  remains the baseline; changes land via E0-03/B-epics, not here.

## Design reference

- Locked mockup Registry view (Collections filter)
- `packages/backend/src/toolhive-rest-client.ts` `listRegistry`
  projection

## Verification

- Findings document answers all four ACs and is reviewed by the human
  before F3-05 starts.
