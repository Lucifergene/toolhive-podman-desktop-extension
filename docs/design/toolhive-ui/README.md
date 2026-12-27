# ToolHive UI design workspace

`index.html` is the durable, authoritative interactive mockup. Edit this file
for future design revisions, not the disposable `.superpowers/brainstorm/`
copies. This directory is not gitignored; include it in version control with
the design documentation when committing. It is not production extension code.

## Open the design

Open `index.html` directly in a browser, or run from the repository root:

```sh
python3 -m http.server 63852 --bind 127.0.0.1 --directory docs/design/toolhive-ui
```

Then open <http://localhost:63852/>. This serves the authoritative directory
without copying it into a new temporary preview session.

## Current agreed direction

- Podman Desktop-native styling, targeting Podman Desktop 1.31.0+.
- Naming: the extension is **MCP Servers** in Podman Desktop and **ToolHive MCP
  Servers** in the extension catalog, with a subtle "Powered by ToolHive" link
  and a community/not-endorsed statement under Diagnostics (proposed; production unchanged). The
  original `../icon/mcp-servers-icon.svg` follows Podman Desktop's understated
  transparent 24×24 sidebar-icon style; neither the ToolHive nor the Model
  Context Protocol logo is used without permission. See the [icon notes](../icon/README.md).
- Primary destinations (inner tabs): Servers, Registry, Settings.
- No Clients, Skills management, Chat Playground, or Custom agents.
- Compact inline Start/Stop, Restart, and more-actions menu.
- Delete belongs last in the menu, separated and confirmed.
- Related-container details/logs links belong in the menu; no Runtime tab or
  sidecar/resource inventory.
- Illustrative data only; no real ToolHive operations or credentials.

## Workload list and status filters

The Servers page stays one table, with orthogonal status tabs and a Local
container / Remote type filter. Tabs are All, Running, Starting / stopping,
Stopped, and Needs attention. The transition tab includes starting, stopping,
and removing. Needs attention includes error, unhealthy, unknown,
unauthenticated, auth retrying, and policy stopped. Policy stopped is attention,
not an ordinary Stopped workload. Auth retrying is explicitly described as
automatic recovery in progress. Exact statuses remain on each row; a compact
info icon beside the status reveals ToolHive's `status_context` on demand,
keeping rows to two lines.

This taxonomy is based on the local ToolHive v0.80.0 CLI and matching upstream
source: `pkg/container/runtime/types.go`, `pkg/core/workload.go`, and
`pkg/workloads/lister/lister.go`. The API exposes Local/Remote separately via
`remote`; it is not a status. The current extension shared type does not yet
carry `remote` or `status_context`, so this is a design target, not a production
claim.

Search recognizes `is:running`, `is:transitioning`, `is:stopped`, and
`is:attention`. Search text is preserved when changing status; contradictory
status tokens normalize to the last one entered; clearing a text filter
preserves the status. Status/type/group filters compose, and changing any of
them clears the current selection.

The sample list includes local and remote workloads across running, starting,
stopped, unhealthy, unauthenticated, auth-retrying, error, and policy-stopped
states. Local vs Remote is a separate dimension from status.

## Status recovery and guided registry preview

Server Overview now shows the exact status, sample ToolHive status context, and
state-specific recovery guidance. Unauthenticated links to an edit preview that
requests an existing ToolHive secret **name**, never its value; Auth retrying
links to proxy logs and explains automatic retries. Local and remote Unhealthy
workloads get distinct guidance. Error and Unknown point to logs, Policy stopped
to configuration review, and in-progress states advise waiting.

Registry cards now open sample entry metadata (source, type, transport, required
inputs) followed by a required-field configuration preview and review summary.
The source data is illustrative, not fetched from ToolHive. No installation or
credential is sent. A collection previews its constituent entries rather than
pretending that multiple workloads can be installed with one generic form.

The Registry page follows Podman Desktop's compact card layout directly (no
extra Catalog tab): three columns at desktop widths, one column on narrow screens, search, a Local / Remote /
Collections type filter, a Cards / List view toggle, refresh, and a distinct
top-right Configure action beside each entry's More details link. Add custom
server remains separate from registry installation. These are sample entries,
not guaranteed catalog content. Publisher logos, featured/installed badges,
and per-server version labels are omitted unless authoritative metadata and
workload matching support them. Production parity requires preserving richer
registry metadata across the shared/backend contract; the current client
projects much of it away.

## Selection-only checkboxes

The Servers list has a select-all checkbox and an accessible checkbox per
visible server row, matching the Images list's selection affordance. The header
checkbox supports partial selection and selects only rows currently shown by
search and filters. A small count appears while selection is active.

Name, Type, Group, and Image / upstream headers are sortable. Click a header to
sort ascending; click it again to reverse direction. The active direction is
shown with an arrow, while unsorted columns show a neutral sort indicator.

## Bulk start preview

**Start selected (N)** sits beside **Add server**. The count includes selected
servers except Running and Starting, and the button stays disabled when none are
eligible. Clicking it simulates independent requests with progress and per-row
outcomes; this is illustrative only and sends no ToolHive operations. The
sample run shows an Unhealthy request failing, an Unauthenticated request being
accepted while the server remains Unauthenticated, and a Stopped server
transitioning to Running. Status changes update eligibility without clearing
the selection. Changing search/status/group still clears selection.

Playwright verified zero/active-only disabled states, mixed selection count,
in-progress state, partial success, honest Unauthenticated status, resulting
Running state, updated eligible count, filter reset, and no browser errors.

Playwright checks covered individual/select-all/indeterminate behavior,
search/status/type/group reset, status token synchronization, lifecycle state
classification, local/remote filtering, bulk-start mixed outcomes, keyboard
Space interaction, accessible names, the existing row menu, narrow viewport
overflow, and no page errors. Desktop and narrow screenshots were visually
inspected.

Perfect and approve the mockup before implementing the production UI.

## Preservation

Saved unchanged from
`.superpowers/brainstorm/7644-1798357460/content/studio-management-no-clients.html`.
Initial SHA-256:
`14023a34df7a8635567f69ad02b27c4c51fd9593035dad5e51ffcb7c7a768eb3`.
