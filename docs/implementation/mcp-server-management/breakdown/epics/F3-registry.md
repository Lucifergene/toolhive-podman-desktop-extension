# F3 · Registry

> **GH issue:** [#14](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/14) · **Wave:** 1 Build · **Journey steps:** Discover, Run
> **Depends on:** F3-01 spike, E0 · **Unblocks:** —

## Outcome

Registry matching the locked mockup: responsive three-column cards,
search, an All/Local/Remote type filter, Cards/List toggle, a Configure
shortcut, More details, refresh, and Add custom server.

## Definition of Done

Per [`../definition-of-ready.md`](../definition-of-ready.md) (epic level).
Additionally: **F3-01 confirmed ToolHive v0.80.0 has no collections data**
(spike
[`2026-12-27-thv-registry-collections-spike.md`](../../../../research/2026-12-27-thv-registry-collections-spike.md)),
so the Collections filter is dropped from v1 and recorded in the
strategy's *Deferred* list — never faked with client-side grouping.

## Scope

- Rework `packages/frontend/src/routes/Registry.svelte` to the mockup.
- Configure flow: shortcut → required fields → review (reusing the
  existing RunForm patterns where sensible), wired to the existing create
  pipeline.
- Add custom server entry point.
- More-details view per registry entry.

## Invariants

- Existing registry refresh/search behavior and its tests are preserved
  or consciously replaced with equivalents.
- Registry entries and forms in the mockup are illustrative; unsupported
  badges, logos and version metadata must not be invented.

## Negative constraints

- Does NOT implement unsupported metadata (source/version badges).
- Does NOT change workload create semantics (owned by the existing
  create pipeline and E0's contract).

## Stories

| ID | Type | Title | Depends on |
|---|---|---|---|
| [F3-01](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/25) | spike | Verify registry collections/groups support in thv v0.80 | — |
| F3-02 | story | Responsive cards + search + All/Local/Remote type filter + toggle | E0-04 |
| F3-03 | story | Configure shortcut + required fields → review flow | F3-02 |
| F3-04 | story | More details + Add custom server | F3-02 |

*F3-05 (Collections filter) was cancelled by the F3-01 spike: ToolHive
v0.80.0 has no collections data. The deferral is recorded in the
strategy's *Deferred* list; no build story exists.*

## References

- Locked mockup Registry view
- F3-01 spike findings
- [`../../../../research/2026-12-27-studio-parity-and-podman-integration.md`](../../../../research/2026-12-27-studio-parity-and-podman-integration.md)
