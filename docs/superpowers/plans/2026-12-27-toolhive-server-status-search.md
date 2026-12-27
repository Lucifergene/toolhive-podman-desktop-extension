# ToolHive Server Status Search Mockup Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Update the ToolHive MCP Servers mockup to synchronize All/Running/Stopped/Needs attention filters with a Podman-style clearable search field and explicit ToolHive status semantics.

**Architecture:** Keep this as an illustrative standalone HTML mockup. A small local parser separates recognized status tokens from ordinary search text, and one derived list filter drives tab selection, rows, and the empty state. Production Svelte/API code is out of scope.

**Tech Stack:** HTML, CSS, vanilla JavaScript, Playwright browser verification.

**Spec:** `docs/superpowers/specs/2026-12-27-toolhive-server-status-search-design.md`

## Global Constraints

- Edit the durable mockup at `docs/design/toolhive-ui/index.html`; synchronize its
  ignored brainstorming preview copy when needed. Do not change production UI.
- `is:stopped` matches only explicit Stopped workloads; Unhealthy and Unauthenticated match Needs attention.
- Switching status filters preserves ordinary search text; clearing an empty result preserves the status filter.
- Keep existing navigation, compact row actions, and narrowly scoped container links unchanged.
- Mockup actions remain illustrative and do not issue ToolHive operations.

## Review Focus

- Manual contradictory status tokens must not leave multiple incompatible tabs active; the most recently selected status wins.
- Clearing the query from a no-results state must preserve status selection while removing regular search text.
- Unhealthy/Unauthenticated states must not appear under Stopped.
- Search must not accidentally match secrets or hidden fields; only visible server name/group/type/source/image/upstream fields are searchable.
- Clearing the search field and switching tabs must keep the visible text, selected filter, and rendered rows in sync.

---

### Task 1: Implement status-query behavior in the interactive mockup

**Files:**
- Modify: `docs/design/toolhive-ui/index.html`

**Interfaces:**
- Produces: `parseServerQuery(value)` returning `{ text, status }`, where `text` is the ordinary search text and `status` is `all | running | stopped | attention`.
- Produces: `setServerStatusFilter(status)` updating the query while preserving ordinary text and ensuring only one recognized status token is active.
- The selected status controls the corresponding filter button and row visibility.

- [x] **Step 1: Add a browser-verifiable behavior checklist**

Cover initial All state; tab selection writes the status token; changing tabs retains ordinary search terms; manually adding/removing a token updates selected status; contradictory status tokens normalize to the most recently entered; explicit Stopped is distinct from attention states; no-results Clear filter preserves status; no-status text clear returns to All.

- [x] **Step 2: Implement query parsing and status-filter synchronization**

Recognize `is:running`, `is:stopped`, and `is:attention` case-insensitively as whole tokens. Treat unrecognized `is:` text as ordinary searchable text. When a user types a new recognized status token, retain the last recognized token in input order and discard conflicting earlier status tokens. Keep the user's ordinary terms intact when a tab changes.

- [x] **Step 3: Update the search and filter presentation**

Place search above the filters; use the existing clearable-input visual treatment and `Search...` placeholder. Keep All / Running / Stopped / Needs attention controls synchronized with the query. Running matches only `Running`; Stopped matches only `Stopped`; Needs attention matches only `Unhealthy` and `Unauthenticated`.

- [x] **Step 4: Add empty-result behavior**

When a nonempty ordinary text query matches no rows, show a concise no-results state and Clear filter action. Clear ordinary text and preserve the active status token. When a status alone has no rows, show status-specific empty copy without offering a clear action that would discard the selected status.

- [x] **Step 5: Verify interactive behavior in the browser**

Use Playwright against the preview URL. Verify every checklist item, the current row action menu still works, and no JavaScript errors occur. Check a narrow viewport for horizontal overflow. Capture and visually inspect the All, Stopped, Needs attention, and no-results states.

Expected: Running has the running sample row; Stopped has only the explicitly stopped sample row; Needs attention has the Unhealthy and Unauthenticated samples; text search composes with each status filter; clear behavior preserves the selected status.

Observed: these expectations passed in the browser against the durable mockup's
preview copy. The full behavior checklist, responsive-width check, row-menu
regression, page-error check, and visual screenshot inspection are recorded in
`docs/design/toolhive-ui/README.md` and the design spec.

### Task 2: Record upstream behavior and verification

**Files:**
- Modify: `docs/research/2026-12-27-studio-parity-and-podman-integration.md`
- Modify: `docs/superpowers/specs/2026-12-27-toolhive-server-status-search-design.md`

- [x] **Step 1: Add source references and concise upstream findings**

Record the reviewed `NavPage.svelte`, `SearchInput.svelte`, `ContainerList.svelte`, `ContainerUtils`, `ContainerEmptyScreen.svelte`, `FilteredEmptyScreen.svelte`, and `ContainerList.spec.ts` behaviors, with direct GitHub links and the explicit ToolHive status-semantic adaptation.

- [x] **Step 2: Record actual browser verification evidence**

List the tested states and note that this remains a mockup, not production component/API verification.

