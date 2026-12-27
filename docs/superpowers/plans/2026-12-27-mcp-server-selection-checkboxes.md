# MCP Server Selection Checkboxes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Podman Images-style row selection checkboxes to the durable MCP Servers mockup, without adding bulk operations.

**Architecture:** Keep selection state in the standalone mockup, keyed by server name. The header checkbox selects or clears the currently filtered rows; search, status, or group changes clear selection to avoid retaining hidden selections. Show a compact selected count when nonzero.

**Tech Stack:** Standalone HTML/CSS/JavaScript and the configured Playwright browser tool.

**Spec:** This plan implements the user-approved selection-only choice in the conversation; see `docs/design/toolhive-ui/README.md` for the design scope.

## Global Constraints

- Keep edits in the durable mockup `docs/design/toolhive-ui/index.html`, its preview copy, the design README, and this plan only.
- Add no bulk-operation controls or backend behavior.
- Preserve existing search/status filter behavior, row actions, and container links.

## Review Focus

- Header selection must reflect none/partial/all visible rows, including an indeterminate state.
- Filtering after a selection must clear selection so hidden rows are not silently included.
- Empty filtered results must leave select-all disabled or unchecked and must not retain a misleading selected count.
- Checkbox input must not trigger the row's server-detail action or row menu.
- Row labels and header label must be accessible; keyboard interaction must work.

---

### Task 1: Add selection-only checkboxes to the saved mockup

**Files:**
- Modify: `docs/design/toolhive-ui/index.html`
- Modify: `.superpowers/brainstorm/32681-1798359599/content/status-search-design.html` (served preview copy)
- Modify: `docs/design/toolhive-ui/README.md`

**Interfaces:**
- Produces: a `Set` of selected visible server names, checkbox controls with accessible names, and a selected-count status message.
- Consumes: existing `renderRows()` output and existing search/status/group filtering.

- [x] **Step 1: Verify selection is absent in the browser**

Check for a header checkbox and server row checkboxes; expected: absent before the change.

- [x] **Step 2: Add selection controls and interactions**

Add one select-all checkbox in the table header and one accessible checkbox per visible workload row. Select-all toggles only currently rendered rows; mixed selection sets the header's `indeterminate` state. Clicking checkboxes must not activate row actions. Reset selection whenever search text, status filter, or group filter changes. Render a compact count only when at least one row is selected. Add no bulk-action toolbar.

- [x] **Step 3: Verify behavior and visual fit in Playwright**

Verify select one, select all, deselect all, indeterminate state, clearing selection on each filter change, empty result, keyboard use, accessible names, row/menu regression, and narrow viewport. Confirm no console/page errors and visually inspect the MCP Servers page.

Expected: checkbox column precedes the server name; selection is functional but offers no bulk actions; hidden filtered-out rows are not selected.

- [x] **Step 4: Update the design notes and run project checks**

Record selection-only scope and verification evidence in the README. Run `npm test` and `git diff --check`.
