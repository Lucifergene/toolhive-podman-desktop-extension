# F1 · Servers table

> **GH issue:** [#12](https://github.com/Lucifergene/toolhive-podman-desktop-extension/issues/12) · **Wave:** 1 Build · **Journey steps:** Monitor, Act
> **Depends on:** E0 · **Unblocks:** F2, F4, F5, F6

## Outcome

The Servers table from the locked mockup: selection with
select-all/indeterminate/count, sortable columns, status tabs synchronized
with the search box, a Local/Remote type filter, clickable status details,
and compact `Start/Stop · Restart · ⋮` actions with container/details
links inside `⋮`.

## Definition of Done

Per [`../definition-of-ready.md`](../definition-of-ready.md) (epic level).
Additionally: every one of the mockup's 12 lifecycle/attention example
states renders correctly from fixtures, and existing behaviors (polling,
delete confirm flow, create pending/failed banners, no-server and
connection-error states) still pass their tests.

## Scope

- Rework `packages/frontend/src/routes/Workloads.svelte` and supporting
  components to the mockup.
- Status tabs: All · Running · Starting/stopping · Stopped ·
  Needs attention. Transitioning covers Starting/Stopping/Removing;
  Needs attention covers Error/Unhealthy/Unknown/Unauthenticated/
  Auth retrying/Policy stopped; ordinary Stopped excludes Policy stopped.
- Search and status tabs stay synchronized (mockup behavior).
- Selection model for bulk operations, with eligibility = every selected
  workload except Running/Starting.
- Show exact backend status, not inferred auth/health.

## Invariants

- Poll cadence and banner/error suppression rules are preserved
  (existing `refresh()` semantics).
- `toolhive.*` configuration keys and stored data untouched.
- Existing routes (`/`, `/workloads/:name`, `/registry`, `/settings`)
  keep their URLs; `/run` legacy handling intact.

## Negative constraints

- Does NOT add bulk stop/delete.
- Does NOT restyle Registry or Detail pages (owned by F3/F4).

## Stories

| ID | Type | Title | Depends on |
|---|---|---|---|
| F1-01 | story | Table layout, sortable columns, exact-status rendering | E0-04 |
| F1-02 | story | Status tabs + synchronized search/type filters | F1-01 |
| F1-03 | story | Selection model (select-all, indeterminate, count) | F1-01 |
| F1-04 | story | Compact row actions + `⋮` menu with container/details links | F1-01 |
| F1-05 | story | Status ⓘ popover linking to detail/recovery | F1-01 |
| F1-06 | story | Preserve & test existing states (loading, empty, error, create banners) | F1-01..F1-04 |
| F1-07 | story | Nav "Powered by ToolHive" attribution + Settings community statement (moved from P1-02 during Wave 1) | F1-01 |

## References

- Locked mockup Servers view: [`../../../../design/toolhive-ui/index.html`](../../../../design/toolhive-ui/index.html)
- Status/search spec: [`../../../../superpowers/specs/2026-12-27-toolhive-server-status-search-design.md`](../../../../superpowers/specs/2026-12-27-toolhive-server-status-search-design.md)
