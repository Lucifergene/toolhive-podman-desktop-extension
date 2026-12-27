# I1 · Integration

> **GH issue:** [#17](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/17) · **Wave:** 2 Integration · **Journey steps:** all
> **Depends on:** all Wave 1 epics · **Unblocks:** H1

## Outcome

Everything comes together: branches merge in dependency order, the
frontend's mock client is swapped for the real backend, and the assembled
feature works end-to-end against a live ToolHive.

## Definition of Done

Per [`../definition-of-ready.md`](../definition-of-ready.md) (epic level).
Additionally: one integration owner performs all merges; build agents
never merge.

## Scope

- Ordered merge: E0 → B1/B2/B3/F1/F3/P1 → F2/F4/F5/F6 → integration.
- Real client swap (mock client stays available behind a flag or dev path
  for tests).
- End-to-end smoke against `thv` v0.80.0 (commit
  `66e87580bdb6f09567284c303f450b1ac643016f` baseline).
- Reconcile contract drift found during merge — fixes land in the owning
  epic's stories, not as drive-bys.

## Invariants

- Merge conflicts resolved by the integration owner with the owning
  agent's input, not silently.
- Full check suite green on the integration branch before each merge.

## Negative constraints

- Agents do not merge, rebase shared history, or push to the integration
  branch.

## Stories

| ID | Type | Title | Depends on |
|---|---|---|---|
| I1-01 | spike | Verify the assembled extension against a real Podman Desktop >= 1.12 runtime | Wave 1 merges |
| I1-02 | story | Ordered merge + real-client swap | all Wave 1 |
| I1-03 | story | Live end-to-end smoke + drift reconciliation | I1-02 |

## References

- [`../../../../research/2026-12-27-studio-parity-and-podman-integration.md`](../../../../research/2026-12-27-studio-parity-and-podman-integration.md)
