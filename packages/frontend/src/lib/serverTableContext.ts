import type { Workload } from '/@shared/src/types';

/**
 * Stage 3 of the `@podman-desktop/ui-svelte` adoption: the shared vocabulary of
 * the Servers table adapter (`serverTableAdapter.svelte`) and its cell renderers.
 *
 * The library `Table` keys rows by object identity (`{#each rows as object
 * (object)}`; its `key` prop only drives collapse state), while the Workloads
 * route's 2s poll replaces the workload objects wholesale. The adapter therefore
 * feeds the Table one stable, reactive row object per workload name — selection,
 * keyboard focus and popover state survive every poll.
 */
export interface ServerRow {
  name: string;
  workload: Workload;
  /** Mirrored from the route's `selected` set (the single source of truth). */
  selected: boolean;
  /** Mirrored from the `workloadEdit` capability; gates the ⋮ menu's edit entry. */
  editable: boolean;
  /** Mirrored transient per-row state (busy while an action RPC is in flight). */
  busy: boolean;
  /** Mirrored transient per-row state (a delete is completing). */
  deleting: boolean;
  /** Mirrored transient per-row state (last action error, TTL-bound in the route). */
  error: string | undefined;
}

/**
 * Transient per-row interaction state owned by the route, keyed by workload
 * name; the adapter mirrors it onto the stable row objects.
 */
export interface ServerRowState {
  busy?: boolean;
  deleting?: boolean;
  error?: string;
}

/**
 * Row-scoped callbacks the cell renderers invoke. Built once by the route from
 * its stable handlers (the functions close over live `$state`, so capturing
 * them at mount is safe) and provided to the renderers through Svelte context.
 */
export interface ServerTableContext {
  navigate: (href: string) => void;
  toggleRow: (checked: boolean, name: string) => void;
  runAction: (name: string, action: 'start' | 'stop' | 'restart') => void;
  requestDelete: (name: string) => void;
  openEdit: (name: string) => void;
  openContainerView: (name: string, view: 'container' | 'logs') => void;
  dismissError: (name: string) => void;
}

/** Context key under which the adapter publishes {@link ServerTableContext}. */
export const serverTableContextKey = Symbol('server-table');
