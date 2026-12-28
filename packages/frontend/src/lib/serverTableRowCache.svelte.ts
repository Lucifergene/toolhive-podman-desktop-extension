import type { Workload } from '/@shared/src/types';
import type { ServerRow, ServerRowState } from './serverTableContext';

/**
 * Mitigation 1 of the ui-svelte Table adoption (Stage 3): the library `Table`
 * keys rows by object identity (`{#each rows as object (object)}` — its `key`
 * prop only drives collapse state), while the Workloads route's 2s poll
 * replaces the workload objects wholesale. The adapter therefore feeds the
 * Table one stable, REACTIVE row object per workload name: `sync` mutates the
 * cached objects in place (every field the cell renderers read is tracked
 * through the `$state` proxy) and prunes rows whose workload vanished, so
 * selection, keyboard focus and popover state survive every poll.
 */
/** Create the stable reactive row object for a workload (declaration-initializer `$state`). */
function createServerRow(workload: Workload): ServerRow {
  const row: ServerRow = $state({
    name: workload.name,
    workload,
    selected: false,
    editable: false,
    busy: false,
    deleting: false,
    error: undefined,
  });
  return row;
}

export class ServerRowCache {
  private readonly cache = new Map<string, ServerRow>();

  sync(
    workloads: Workload[],
    selected: Set<string>,
    canEdit: boolean,
    rowStates: Record<string, ServerRowState>,
  ): ServerRow[] {
    const next: ServerRow[] = [];
    const seen = new Set<string>();
    for (const w of workloads) {
      seen.add(w.name);
      let row = this.cache.get(w.name);
      if (!row) {
        row = createServerRow(w);
        this.cache.set(w.name, row);
      }
      row.workload = w;
      row.selected = selected.has(w.name);
      row.editable = canEdit;
      const state = rowStates[w.name];
      row.busy = state?.busy === true;
      row.deleting = state?.deleting === true;
      row.error = state?.error;
      next.push(row);
    }
    for (const name of this.cache.keys()) {
      if (!seen.has(name)) this.cache.delete(name);
    }
    return next;
  }
}
