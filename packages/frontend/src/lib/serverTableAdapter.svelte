<style>
.srv-table-wrap {
  display: block;
  width: 100%;
}

/* Our header replaces the library one (mouse-only, no aria-sort, Toggle-all
     checkbox we do not use) — hide the LIBRARY's own header row only. Our row
     is adopted into the rowgroup by the effect below (FR-A: columnheaders must
     live inside the ARIA table), so the rowgroup itself stays visible. */
.srv-table-wrap :global(div[role='table'] > div[role='rowgroup']:first-child > div[role='row']:first-child) {
  display: none;
}

/* The library Table root is `w-full mx-5`, which overflows its parent by
     the two 20px margins; re-fit it so the NavPage content region never grows
     a horizontal scrollbar. The header row below aligns through its own mx-5
     wrapper + the same grid template. */
.srv-table-wrap :global(div[role='table']) {
  width: calc(100% - 2.5rem);
}

.srv-header-row {
  /* Mirrors the grid template the library derives internally (Table.svelte
       1.31.0): 20px expander + 32px selection + the column widths defined in
       `columns` above + a 5px trailing spacer. Keep both in sync. */
  --srv-grid-cols: 20px 32px 22% 15% 15% 1fr 118px 5px;
  display: grid;
  grid-template-columns: var(--srv-grid-cols);
  gap: 2px;
  height: 28px;
  align-items: center;
  color: var(--pd-table-header-text, var(--thv-muted));
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

/* R02: the header cell is the native Table's flex composition (Table.svelte
   1.31.0: `flex flex-row items-center whitespace-nowrap` + a
   `overflow-hidden text-ellipsis` label box) instead of an overflow-hidden
   cell. The focusable sort button and the Select-all checkbox must paint
   their complete 2px/2px focus ring: the cell no longer clips, and the
   ellipsis lives on the label inside the control. */
.srv-head-cell {
  min-width: 0;
  display: flex;
  align-items: center;
  white-space: nowrap;
}

.srv-head-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.selection-heading {
  justify-content: center;
}

.actions-heading {
  justify-content: flex-end;
  padding-right: 16px;
}

/* R04: label and glyph share the line — the native Table composes its sort
   header as a flex row of an ellipsized label box and an inline glyph. */
.sort-button {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-transform: inherit;
  letter-spacing: inherit;
  cursor: pointer;
}

.sort-button:hover {
  color: var(--pd-default-text, inherit);
}

.sort-button:focus-visible {
  outline: 2px solid var(--pd-button-focus-ring, var(--thv-accent));
  outline-offset: 2px;
  border-radius: 2px;
}

.sort-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* D12: the native Table's sort marks — FontAwesome solid glyphs (faSort /
   faSortUp / faSortDown) through svelte-fa — replace the 9px text arrows.
   The svg is svelte-fa's own, so the rules go through :global; height drives
   width through the glyph's aspect ratio. The 2px inset is the native
   header's own pl-0.5 glyph padding (a library internal per S1), not a new
   custom spacing value. */
.sort-button :global(.sort-mark) {
  flex: none;
  margin-left: 2px;
  width: auto;
  height: 11px;
}

/* Native Table: only the UNsorted column's mark takes the header-unsorted
   role; the active mark keeps the header text color. */
.sort-button :global(.sort-mark-unsorted) {
  color: var(--pd-table-header-unsorted, #464649);
}

.srv-loading-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 48px;
  margin: 0 1.25rem 8px;
  padding: 0 12px;
  border: 1px solid var(--pd-content-table-border, var(--thv-border));
  border-radius: 8px;
  background: var(--pd-content-card-bg, transparent);
}

/* Responsive columns (locked mockup): Group + Image fold away under 900px and
     Type under 600px. The header cells hide through their classes; the body
     cells hide through nth-child — with no selectable column every
     [role="row"] owns cells 1=expander 2=selection 3..8=columns — and the grid
     template shrinks in lockstep (the !important out-weighs the Table inline
     --table-grid-table-columns style). */
@media (max-width: 900px) {
  .srv-header-row {
    --srv-grid-cols: 20px 32px 22% 15% 118px 5px;
  }

  .col-group,
  .col-image {
    display: none;
  }

  .srv-table-wrap :global(div[role='table']) {
    --table-grid-table-columns: 20px 32px 22% 15% 118px 5px !important;
  }

  .srv-table-wrap :global([role='row'] > [role='cell']:nth-child(5)),
  .srv-table-wrap :global([role='row'] > [role='cell']:nth-child(6)) {
    display: none;
  }
}

@media (max-width: 600px) {
  .srv-header-row {
    --srv-grid-cols: 20px 32px 22% 118px 5px;
  }

  .source-col {
    display: none;
  }

  .srv-table-wrap :global(div[role='table']) {
    --table-grid-table-columns: 20px 32px 22% 118px 5px !important;
  }

  .srv-table-wrap :global([role='row'] > [role='cell']:nth-child(4)) {
    display: none;
  }
}
</style>

<script lang="ts">
/*
 * The Servers table adapter (Stage 3 of the @podman-desktop/ui-svelte adoption):
 * renders the library `Table` — Podman Desktop's native card-row table — behind
 * the two mitigations the adoption spike requires
 * (docs/research/2026-12-28-ui-svelte-adoption-spike.md, AC3):
 *
 * 1. Stable row reconciliation: the library keys rows by object identity
 *    (its `key` prop only drives collapse state) while the route's 2s poll
 *    replaces workload objects wholesale. This component keeps a reactive
 *    row-object cache keyed by workload name (serverTableContext.ts) and
 *    feeds the Table those stable objects, so selection, keyboard focus and
 *    popover state survive every poll.
 * 2. Keyboard-sortable headers: the library's sort headers are mouse-only
 *    columnheader divs with no tabindex and no aria-sort. This component
 *    renders its own grid-aligned header row with the exact focusable sort
 *    buttons, aria-sort semantics and accessible names the custom table had
 *    (serverTable.ts stays the sort engine — no comparators are passed, so
 *    the library's own sorting machinery stays dormant and our order renders
 *    as-is), and display:none's the library's inert header.
 *
 * The library's built-in selection column is unused as well: its checkboxes
 * are titled "Toggle " + kind, which would lose the per-row accessible names
 * ("Select server " + name); selection is a custom column driving the route's
 * `selected` set unchanged.
 */
import { setContext } from 'svelte';
import { faSort, faSortDown, faSortUp } from '@fortawesome/free-solid-svg-icons';
import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { Fa } from 'svelte-fa';
import { Checkbox, Spinner, Table, TableColumn, TableRow, TableSimpleColumn } from '@podman-desktop/ui-svelte';
import type { Workload } from '/@shared/src/types';
import { workloadType, type SortKey } from './serverTable';
import {
  serverTableContextKey,
  type ServerRow,
  type ServerRowState,
  type ServerTableContext,
} from './serverTableContext';
import { ServerRowCache } from './serverTableRowCache.svelte';
import ServerTableSelectionCell from './serverTableSelectionCell.svelte';
import ServerTableNameCell from './serverTableNameCell.svelte';
import ServerTableGroupCell from './serverTableGroupCell.svelte';
import ServerTableImageCell from './serverTableImageCell.svelte';
import ServerTableActionsCell from './serverTableActionsCell.svelte';

let {
  visible = [],
  selected = new Set<string>(),
  rowStates = {},
  sortBy = 'name',
  sortDir = 'asc',
  loading = false,
  canEdit = false,
  onSort,
  onToggleAll,
  onToggleRow,
  context,
}: {
  /** The filtered + sorted workload list (serverTable.ts stays the engine); the render order is final. */
  visible?: Workload[];
  /** The route's selection set: the single source of truth, mirrored onto the row objects. */
  selected?: Set<string>;
  /** The route's transient per-row interaction state, keyed by workload name. */
  rowStates?: Record<string, ServerRowState>;
  sortBy?: SortKey;
  sortDir?: 'asc' | 'desc';
  /** True while the first workloads fetch is still pending (renders the loading row, `aria-busy`). */
  loading?: boolean;
  /** The `workloadEdit` capability gate, mirrored onto the row objects for the ⋮ menu. */
  canEdit?: boolean;
  onSort?: (key: SortKey) => void;
  onToggleAll?: (checked: boolean) => void;
  onToggleRow?: (checked: boolean, name: string) => void;
  context: ServerTableContext;
} = $props();

// svelte-ignore state_referenced_locally — the context bundle is built once by
// the route from stable handlers; capturing the initial value is the contract.
setContext(serverTableContextKey, context);

// Column definitions — widths are the single source the header grid mirrors.
const columns: TableColumn<ServerRow, any>[] = [
  new TableColumn<ServerRow>('', { width: '32px', align: 'center', renderer: ServerTableSelectionCell }),
  new TableColumn<ServerRow>('Name', { width: '22%', renderer: ServerTableNameCell, overflow: true }),
  new TableColumn<ServerRow, string>('Type', {
    width: '15%',
    renderMapping: row => workloadType(row.workload),
    renderer: TableSimpleColumn,
  }),
  new TableColumn<ServerRow>('Group', { width: '15%', renderer: ServerTableGroupCell }),
  new TableColumn<ServerRow>('Image / endpoint', { width: '1fr', renderer: ServerTableImageCell }),
  new TableColumn<ServerRow>('Actions', {
    width: '118px',
    renderer: ServerTableActionsCell,
    overflow: true,
    excludeFromRowClick: true,
  }),
];
// No `selectable`/`children`/`onClick`: selection is the custom first column,
// rows are never expandable and navigation goes through the Name link.
const tableRow = new TableRow<ServerRow>({});

const sortableColumns: Array<{ key: SortKey; label: string; className: string }> = [
  { key: 'name', label: 'Name', className: 'col-name' },
  { key: 'source', label: 'Type', className: 'col-type source-col' },
  { key: 'group', label: 'Group', className: 'col-group secondary-col' },
  { key: 'image', label: 'Image / endpoint', className: 'col-image secondary-col' },
];

/** The sort mark each column header shows (D12: the native Table icon family). */
function sortIcon(key: SortKey): IconDefinition {
  if (sortBy !== key) return faSort;
  return sortDir === 'asc' ? faSortUp : faSortDown;
}

/** aria-sort for each column header. */
function ariaSortFor(key: SortKey): 'ascending' | 'descending' | 'none' {
  if (sortBy !== key) return 'none';
  return sortDir === 'asc' ? 'ascending' : 'descending';
}

const selectedVisibleCount = $derived(visible.filter(w => selected.has(w.name)).length);
const allVisibleSelected = $derived(visible.length > 0 && selectedVisibleCount === visible.length);
const someVisibleSelected = $derived(selectedVisibleCount > 0 && selectedVisibleCount < visible.length);

// --- Mitigation 1: stable row-object cache ------------------------------------------
// The Table reconciles rows by object identity, so every poll must find the SAME
// row object for a given workload name. The cache owns those objects; the
// $effect.pre sync (serverTableRowCache.svelte.ts) mutates them in place and
// prunes rows whose workload vanished.
const rowCache = new ServerRowCache();
let rows = $state<ServerRow[]>([]);

$effect.pre(() => {
  rows = rowCache.sync(visible, selected, canEdit, rowStates);
});

/**
 * FR-A review: the custom sort-header row must live INSIDE the ARIA table, or
 * screen readers see a headerless table and lose the in-table aria-sort
 * context. The library Table has no header slot, so adopt our row into its
 * (first) rowgroup after render. appendChild of an already-child is a no-op,
 * so re-runs are safe; Svelte keeps patching the row's contents in place.
 */
let wrapEl: HTMLDivElement | undefined = $state();
$effect(() => {
  const wrap = wrapEl;
  if (!wrap) return;
  const header = wrap.querySelector<HTMLElement>('[data-testid="servers-header"]');
  const rowgroup = wrap.querySelector<HTMLElement>('div[role="table"] > div[role="rowgroup"]:first-child');
  if (header && rowgroup && header.parentElement !== rowgroup) {
    rowgroup.appendChild(header);
  }
});
</script>

<div class="srv-table-wrap" bind:this={wrapEl} aria-busy={loading ? 'true' : undefined}>
  <div class="srv-header-row" role="row" data-testid="servers-header">
    <div role="columnheader" class="srv-head-cell"></div>
    <div role="columnheader" class="srv-head-cell selection-heading">
      {#if !loading}
        <Checkbox
          class="justify-center"
          title="Select all visible MCP servers"
          checked={allVisibleSelected}
          indeterminate={someVisibleSelected}
          disabled={visible.length === 0}
          onclick={checked => onToggleAll?.(checked)} />
      {/if}
    </div>
    {#each sortableColumns as col (col.key)}
      <div role="columnheader" class="srv-head-cell {col.className}" aria-sort={ariaSortFor(col.key)}>
        {#if loading}
          <span class="srv-head-text">{col.label}</span>
        {:else}
          <button
            type="button"
            class="sort-button"
            aria-label="Sort by {col.key}; currently {sortBy === col.key ? sortDir : 'unsorted'}"
            onclick={() => onSort?.(col.key)}>
            <span class="sort-label">{col.label}</span>
            <Fa icon={sortIcon(col.key)} class="sort-mark{sortBy === col.key ? '' : ' sort-mark-unsorted'}" />
          </button>
        {/if}
      </div>
    {/each}
    <div role="columnheader" class="srv-head-cell actions-heading"><span class="srv-head-text">Actions</span></div>
    <div role="columnheader" class="srv-head-cell"></div>
  </div>

  {#if loading}
    <div class="srv-loading-row" role="status">
      <Spinner size="1em" label="Loading MCP servers" />Loading MCP servers…
    </div>
  {:else}
    <Table
      data={rows}
      columns={columns}
      row={tableRow}
      kind="MCP servers"
      key={(r: ServerRow) => r.name}
      label={(r: ServerRow) => r.name} />
  {/if}
</div>
