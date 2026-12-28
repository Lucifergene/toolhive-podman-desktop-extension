import type { Workload } from '/@shared/src/types';
import { isStoppedStatus, isTransitioningStatus, needsAttentionStatus } from '/@shared/src/types';

/**
 * Pure logic of the Servers table (locked mockup: docs/design/toolhive-ui/index.html).
 *
 * The search box is the single source of truth for the status filter: a tab click rewrites
 * the `is:<status>` token, and typing a token flips the active tab. Ordinary search text is
 * always preserved; contradictory tokens normalize to the last one (mockup behavior).
 */

/** Status tab keys; the search-box token vocabulary shares these values. */
export type StatusFilter = 'all' | 'running' | 'transitioning' | 'stopped' | 'attention';

/** Tab labels exactly as the locked mockup renders them. */
export const STATUS_FILTER_LABELS: Record<StatusFilter, string> = {
  all: 'All',
  running: 'Running',
  transitioning: 'Starting / stopping',
  stopped: 'Stopped',
  attention: 'Needs attention',
};

/** Ordered tab list (mockup order). */
export const STATUS_FILTERS: StatusFilter[] = ['all', 'running', 'transitioning', 'stopped', 'attention'];

/** Per-tab empty-state copy fragment: `No {label} MCP servers.` (mockup wording). */
export const STATUS_FILTER_EMPTY_LABELS: Record<Exclude<StatusFilter, 'all'>, string> = {
  running: 'running',
  transitioning: 'starting or stopping',
  stopped: 'stopped',
  attention: 'servers needing attention',
};

/** Local/Remote type filter values. */
export type TypeFilter = 'all' | 'local' | 'remote';

const STATUS_TOKEN = /(^|\s)is:(running|transitioning|stopped|attention)(?=\s|$)/gi;

export interface ServerQuery {
  /** Ordinary search text with every recognized `is:` token removed and whitespace collapsed. */
  text: string;
  /** Status filter claimed by the LAST recognized token; 'all' when none is present. */
  status: StatusFilter;
  /** How many tokens were recognized (used to normalize contradictory input). */
  statusCount: number;
}

/** Split a search-box value into ordinary text plus the active status token (last one wins). */
export function parseServerQuery(value: string): ServerQuery {
  const matches = [...value.matchAll(STATUS_TOKEN)];
  const last = matches.at(-1);
  const text = value.replace(STATUS_TOKEN, ' ').replace(/\s+/g, ' ').trim();
  return { text, status: (last ? last[2].toLowerCase() : 'all') as StatusFilter, statusCount: matches.length };
}

/** Compose the search-box value for a status-tab change, preserving ordinary text (mockup behavior). */
export function searchValueForStatus(currentValue: string, status: StatusFilter): string {
  const { text } = parseServerQuery(currentValue);
  return [text, status === 'all' ? '' : `is:${status}`].filter(Boolean).join(' ');
}

/**
 * The Type column: derived from `remote` ONLY — never from labels, package or transport
 * (payload spike: absence of `remote` means a local container).
 */
export function workloadType(w: Workload): 'Local container' | 'Remote' {
  return w.remote === true ? 'Remote' : 'Local container';
}

/**
 * The Image / endpoint column: containers show their image (`package`); remotes show the local
 * proxy `url` — the upstream remote URL is detail-page-only data (payload spike D1).
 */
export function workloadImage(w: Workload): string {
  return w.remote === true ? (w.url ?? '') : (w.package ?? '');
}

/** Exact backend status formatted for display only: underscores become spaces, nothing is remapped. */
export function formatStatus(status: string): string {
  return status.replaceAll('_', ' ');
}

/**
 * R01 display role: hard-failure statuses take the host ERROR visual tone
 * (`--pd-state-error`), distinct from the advisory/degraded WARNING_STATUSES
 * amber. VISUAL MAPPING ONLY — the exact backend status still drives every
 * surface (text, recovery guidance, action eligibility) and the shared
 * taxonomy is untouched. `error` is the only v0.80.0 member; a status outside
 * the enum invents no role.
 */
export function isErrorStatus(status: string): boolean {
  return status === 'error';
}

export interface WorkloadQuery {
  status: StatusFilter;
  type: TypeFilter;
  /** 'all' or an exact group name. */
  group: string;
  text: string;
}

/**
 * Compose the three filter dimensions. The status dimension uses the shared taxonomy helpers:
 * transitioning = starting|stopping|removing; needs-attention = error|unhealthy|unknown|
 * unauthenticated|auth_retrying|policy_stopped; ordinary stopped is exactly 'stopped' and so
 * excludes policy_stopped.
 */
export function filterWorkloads(workloads: Workload[], query: WorkloadQuery): Workload[] {
  const text = query.text.toLowerCase();
  return workloads.filter(w => {
    const statusMatch =
      query.status === 'all' ||
      (query.status === 'running' && w.status === 'running') ||
      (query.status === 'transitioning' && isTransitioningStatus(w.status)) ||
      (query.status === 'stopped' && isStoppedStatus(w.status)) ||
      (query.status === 'attention' && needsAttentionStatus(w.status));
    const typeMatch = query.type === 'all' || (query.type === 'remote' ? w.remote === true : w.remote !== true);
    const groupMatch = query.group === 'all' || query.group === w.group;
    const searchable = `${w.name} ${w.group ?? ''} ${workloadType(w)} ${workloadImage(w)}`.toLowerCase();
    return statusMatch && typeMatch && groupMatch && searchable.includes(text);
  });
}

/** Sortable columns (mockup: Name, Type, Group, Image / endpoint). */
export type SortKey = 'name' | 'source' | 'group' | 'image';
export type SortDirection = 'asc' | 'desc';

/** Locale-aware sort over a copy, like the mockup (sensitivity 'base', direction multiplication). */
export function sortWorkloads(list: Workload[], key: SortKey, direction: SortDirection): Workload[] {
  const value = (w: Workload): string => {
    switch (key) {
      case 'name':
        return w.name;
      case 'source':
        return workloadType(w);
      case 'group':
        return w.group ?? '';
      case 'image':
        return workloadImage(w);
    }
  };
  const factor = direction === 'asc' ? 1 : -1;
  return [...list].sort(
    (a, b) => String(value(a)).localeCompare(String(value(b)), undefined, { sensitivity: 'base' }) * factor,
  );
}

/**
 * Bulk-start eligibility (F1-03, consumed by F2): every selected workload EXCEPT Running and
 * Starting — including Unhealthy and Unauthenticated. Selection of ineligible rows is skipped,
 * never blocked; an accepted start never proves authentication or health.
 */
export function bulkStartEligible(workloads: Workload[], selected: Iterable<string>): Workload[] {
  const names = new Set(selected);
  return workloads.filter(w => names.has(w.name) && w.status !== 'running' && w.status !== 'starting');
}
