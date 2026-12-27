# ToolHive server status search design

## Intent

Bring the Podman Desktop Containers search/status interaction to the ToolHive
MCP Servers mockup so people can combine text search with server status filters.

## Design

- Keep a clearable search field above the status filters.
- Provide **All**, **Running**, **Stopped**, and **Needs attention** filters.
- Selecting Running or Stopped adds the corresponding `is:running` or
  `is:stopped` token to the search field, preserving all other typed search text.
- Selecting All removes only the running/stopped token and preserves other text.
- Manually adding/removing a status token updates the corresponding selected
  filter. Contradictory running and stopped tokens are normalized so only the
  most recently selected status filter remains.
- Text matching ignores recognized `is:` tokens and searches only the server
  name, group, source/type, and image/upstream fields shown in the list.
- `is:stopped` matches only the explicit **Stopped** workload state. It does not
  include Unhealthy or Unauthenticated workloads; those remain available under
  **Needs attention**.
- A no-results state offers Clear filter. Clearing removes ordinary text filters
  but preserves the chosen status filter, matching Containers behavior.
- No matching list becomes an appropriately labeled empty state. Mockup actions
  remain illustrative and do not perform ToolHive operations.

## Approaches considered

1. Mirror native Containers semantics exactly: `is:stopped` means any state
   other than Running. Rejected for ToolHive because it would classify Unhealthy
   and Unauthenticated servers as stopped.
2. Reuse native search-token/tab synchronization but keep ToolHive's explicit
   state meaning and a separate Needs attention filter. Selected to preserve
   both the familiar interaction and truthful workload status.

## Scope and constraints

- Update only the durable interactive design mockup, its disposable preview
  copy, and design documentation. Do not implement production extension behavior
  or change API contracts.
- Keep the current three primary destinations, compact row actions, and narrow
  container-link integration unchanged.
- The mockup's status and workload data remain illustrative.

## Verification

Verify that status filters and search text stay synchronized, switching filters
preserves ordinary text, clearing an empty result preserves status, and
Unhealthy/Unauthenticated workloads appear under Needs attention rather than
Stopped. Check the no-results state, keyboard input, narrow layout, and browser
console.

## Mockup verification record

The durable mockup at `docs/design/toolhive-ui/index.html` was exercised in the
interactive preview. Browser checks passed for initial All state; status-token
insertion; text/status composition; filter switching with text preservation;
manual uppercase token entry; contradictory-token normalization; explicit
Stopped versus Needs attention states; no-results clear preserving status;
clearing ordinary text returning to All; unknown `is:` text; row-action menu
regression; and 390px viewport overflow. No page errors were reported. Screenshots
of All, Stopped, Needs attention, and no-results states were visually inspected.
This verifies the standalone mockup only, not production Svelte components or
Podman Desktop accessibility behavior.

## Status model refinement (2026-12-27)

The original four-filter design above is superseded by the richer ToolHive
status model. The current saved mockup uses one table with **All**, **Running**,
**Starting / stopping**, **Stopped**, and **Needs attention** tabs, plus a
separate **All types / Local container / Remote** filter. `is:transitioning`
matches `starting`, `stopping`, and `removing`; `is:attention` matches `error`,
`unhealthy`, `unknown`, `unauthenticated`, `auth_retrying`, and
`policy_stopped`. Policy-stopped is attention, not ordinary stopped. Exact
status and available status context remain on the row. The dimensions compose;
changing status, type, or group clears selection.

The classification follows ToolHive v0.80.0 (`thv version` in the local
environment): `pkg/container/runtime/types.go` defines the status enum,
`pkg/core/workload.go` exposes `Remote` and `StatusContext`, and
`pkg/workloads/lister/lister.go` explains why remote auth-retrying and unhealthy
workloads may remain visible without `--all`. This refinement is mockup-only;
the extension's shared `Workload` type still needs `remote` and `status_context`
before production UI can rely on those fields.
