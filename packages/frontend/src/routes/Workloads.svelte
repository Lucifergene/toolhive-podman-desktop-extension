<style>
.actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.toolbar {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
}

.toolbar-left {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
}

.toolbar input[type='search'] {
  width: 288px;
  max-width: 100%;
  border: 0;
  border-bottom: 1px solid var(--thv-muted);
  border-radius: 0;
  padding: 6px 2px;
  background: transparent;
  color: var(--pd-default-text, inherit);
}

.toolbar input[type='search']::placeholder {
  color: var(--thv-muted);
}

.toolbar select {
  border: 1px solid var(--thv-border);
  border-radius: 4px;
  background: var(--pd-content-bg, transparent);
  padding: 5px 8px;
}

.small {
  font-size: 11px;
}

.muted {
  color: var(--thv-muted);
}

.filters {
  display: flex;
  gap: 5px;
  border-bottom: 1px solid var(--thv-border);
  overflow: auto;
}

.tab {
  border: 0;
  border-bottom: 3px solid transparent;
  background: none;
  color: var(--thv-muted);
  padding: 8px 13px;
  white-space: nowrap;
  cursor: pointer;
}

.tab[aria-pressed='true'] {
  border-bottom-color: var(--thv-accent);
  color: var(--thv-accent);
}

.srv-table-frame {
  overflow-x: auto;
}

.srv-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0 6px;
  text-align: left;
  table-layout: fixed;
}

.srv-table th {
  padding: 0 12px;
  color: var(--thv-muted);
  font-size: 10px;
  font-weight: 650;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.selection-heading {
  width: 42px;
  text-align: center;
}

.col-name {
  width: 22%;
}

.col-type {
  width: 15%;
}

.col-group {
  width: 15%;
}

.actions-heading {
  width: 118px;
  padding-right: 16px;
  text-align: right;
}

.sort-button {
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

.sort-mark {
  margin-left: 3px;
  font-size: 9px;
  opacity: 0.65;
}

.srv-table td {
  padding: 8px 12px;
  border-top: 1px solid var(--thv-border);
  border-bottom: 1px solid var(--thv-border);
  background: color-mix(in srgb, var(--pd-default-text, #777) 4%, var(--pd-content-bg, transparent));
  vertical-align: middle;
  overflow-wrap: anywhere;
}

.srv-table td:first-child,
.srv-table td.selection-cell {
  border-left: 1px solid var(--thv-border);
  border-radius: 7px 0 0 7px;
}

.srv-table td:last-child,
.srv-table td.actions-cell {
  border-right: 1px solid var(--thv-border);
  border-radius: 0 7px 7px 0;
}

.selection-cell {
  text-align: center;
}

.select-box {
  width: 16px;
  height: 16px;
  accent-color: var(--thv-accent);
  vertical-align: middle;
  cursor: pointer;
}

.select-box:disabled {
  cursor: not-allowed;
}

.name-cell {
  min-width: 0;
}

.server-name {
  color: var(--pd-default-text, inherit);
  font-weight: 550;
  text-decoration: none;
}

.server-name:hover {
  color: var(--thv-accent);
}

.status-row {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 3px;
}

.status {
  color: var(--thv-muted);
  font-size: 10px;
  text-transform: uppercase;
}

.status.warning {
  color: var(--thv-warning-text);
}

.badge {
  display: inline-block;
  padding: 3px 7px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--pd-default-text, #777) 12%, transparent);
  font-size: 10px;
  white-space: nowrap;
}

.truncate {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--thv-muted);
  font-size: 11px;
}

.actions-cell {
  padding-right: 16px;
}

.row-actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 4px;
  flex-wrap: nowrap;
}

.icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 6px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.icon-button:hover:not(:disabled) {
  background: color-mix(in srgb, var(--pd-default-text, #777) 10%, transparent);
}

.icon-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.icon-button svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.row-error {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
}

.row-error-dismiss {
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
}

.callout {
  margin-top: 4px;
  padding: 12px 15px;
  border-left: 2px solid var(--thv-accent);
  background: color-mix(in srgb, var(--pd-default-text, #777) 5%, var(--pd-content-bg, transparent));
  color: var(--thv-muted);
  font-size: 11px;
}

.callout strong {
  color: var(--pd-default-text, inherit);
}

@media (max-width: 900px) {
  .secondary-col {
    display: none;
  }
}

@media (max-width: 600px) {
  .source-col {
    display: none;
  }
}
</style>

<script lang="ts">
import { focusHeading } from '../lib/focusHeading';
import { onDestroy, onMount } from 'svelte';
import { router } from 'tinro';
import type { BulkStartResult, ServerInfo, Workload } from '/@shared/src/types';
import { ToolHiveDeleteTimeoutError, WARNING_STATUSES } from '/@shared/src/types';
import { toolhiveClient } from '../api/client';
import AddServerDialog from '../lib/AddServerDialog.svelte';
import BulkStartDialog from '../lib/BulkStartDialog.svelte';
import BulkStartFeedback from '../lib/BulkStartFeedback.svelte';
import DeleteConfirmDialog from '../lib/DeleteConfirmDialog.svelte';
import EditConfigurationDialog from '../lib/EditConfigurationDialog.svelte';
import GroupsDialog from '../lib/GroupsDialog.svelte';
import StatusBadge from '../lib/StatusBadge.svelte';
import StatusInfo from '../lib/StatusInfo.svelte';
import RowMenu from '../lib/RowMenu.svelte';
import ErrorBanner from '../lib/ErrorBanner.svelte';
import { dismissVersionWarning, isVersionWarningDismissed } from '../lib/session';
import {
  STATUS_FILTERS,
  STATUS_FILTER_EMPTY_LABELS,
  STATUS_FILTER_LABELS,
  bulkStartEligible,
  filterWorkloads,
  formatStatus,
  parseServerQuery,
  searchValueForStatus,
  sortWorkloads,
  workloadImage,
  workloadType,
  type SortKey,
  type StatusFilter,
  type TypeFilter,
} from '../lib/serverTable';

let {
  onAddServer = () => undefined,
  onBulkStart = openBulkStartPreview,
}: {
  onAddServer?: (prefill?: { image?: string; name?: string }) => void;
  /**
   * F2 bulk-start hook: receives the eligible selection (every selected workload except
   * Running/Starting, including Unhealthy and Unauthenticated). Defaults to the built-in
   * preview dialog → confirm → results callout flow; pass an override to intercept it
   * (tests do). F1 renders the trigger and keeps it disabled while the eligible count is
   * zero or a bulk run is in flight.
   */
  onBulkStart?: (targets: Workload[]) => void;
} = $props();

const POLL_MS = 2000;
const DELETE_POLL_MS = 2000;
const DELETE_MAX_MS = 30_000;
const RECOVER_POLL_MS = 1000;
const RECOVER_MAX_MS = 60_000;
const RECOVER_MAX_CONSECUTIVE_RPC_FAILURES = 3;
const ACTION_ERROR_TTL_MS = 10_000;

interface RowState {
  busy?: boolean;
  deleting?: boolean;
  error?: string;
}

let workloads = $state<Workload[]>([]);
let loading = $state(true);
let serverInfo = $state<ServerInfo | undefined>();
let bannerError = $state<{ name?: string; message: string } | undefined>();
let recovering = $state(false);
let recoverError = $state<string | undefined>();
let versionDismissed = $state(isVersionWarningDismissed());
let connectOnly = $state(false);
// True once a getWorkloads call has succeeded: the zero-workloads empty state is only truthful after that.
let loaded = false;
// Interaction state keyed by workload name: survives polls, pruned only when the row vanishes.
let rows = $state<Record<string, RowState>>({});
// Names whose DELETE completed locally; hidden until a poll stops reporting them.
const deletedLocally = new Set<string>();
let timer: ReturnType<typeof setInterval> | undefined;
let destroyed = false;
const errorTimers = new Set<ReturnType<typeof setTimeout>>();
let refreshing = false;

// --- Servers table state (locked mockup) -----------------------------------------------
// The search box is the source of truth for the status filter; the tabs stay synchronized
// by rewriting the `is:<status>` token inside it.
let searchValue = $state('');
let typeFilter = $state<TypeFilter>('all');
let groupFilter = $state('all');
let sortBy = $state<SortKey>('name');
let sortDir = $state<'asc' | 'desc'>('asc');
// Selected workload names: survives polls, cleared when a filter dimension changes or the row vanishes.
let selected = $state(new Set<string>());

// --- Edit & groups (F5) ---------------------------------------------------------------------
/** Edit dialog target: the workload name plus the exact status snapshot at open time. */
interface EditTarget {
  name: string;
  status: string;
}
let editTarget = $state<EditTarget | undefined>();
let groupsOpen = $state(false);

// --- Delete confirmation (PA, locked mockup modal) -------------------------------------------
/** The workload name whose delete-confirmation modal is open; one confirmation at a time. */
let deleteTarget = $state<string | undefined>();

// --- Add server (F7) ------------------------------------------------------------------------
/** The shared "Add server ▾" dialog state; the continuation hands the reference to onAddServer. */
let addOpen = $state(false);

/** B3 capability gates: an unsupported surface is absent, never disabled-and-confusing. */
const canEditWorkload = $derived(serverInfo?.capabilities?.workloadEdit === true);
const canManageGroups = $derived(serverInfo?.capabilities?.groups === true);

function openEdit(w: Workload): void {
  editTarget = { name: w.name, status: w.status };
}
function closeEdit(): void {
  editTarget = undefined;
}
/** KICK-OFF only: close, refresh and return to the table — the edit banners and the row poll show the outcome. */
function editSubmitted(): void {
  editTarget = undefined;
  void refresh();
  router.goto('/');
}

const errName = (e: unknown): string | undefined =>
  e && typeof e === 'object' ? (e as { name?: string }).name : undefined;
function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === 'string') return e;
  return String((e as { message?: string } | undefined)?.message ?? e);
}
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

function patchRow(name: string, patch: Partial<RowState>) {
  rows[name] = { ...rows[name], ...patch };
}

function setRowError(name: string, message: string, ttl = ACTION_ERROR_TTL_MS) {
  patchRow(name, { error: message });
  if (ttl > 0) {
    const t = setTimeout(() => {
      errorTimers.delete(t);
      if (rows[name]?.error === message) patchRow(name, { error: undefined });
    }, ttl);
    errorTimers.add(t);
  }
}

async function refresh() {
  if (refreshing) return;
  refreshing = true;
  try {
    let info: ServerInfo | undefined;
    try {
      info = await toolhiveClient.getServerInfo();
    } catch (e) {
      if (errName(e) === 'ToolHiveConnectionError' || errName(e) === 'ToolHiveApiError') {
        bannerError = e as Error;
        return;
      }
    }
    if (destroyed) return;
    serverInfo = info;
    if (info?.mode === 'none') {
      workloads = [];
      bannerError = undefined;
      rows = {};
      return;
    }
    try {
      const list = (await toolhiveClient.getWorkloads()) ?? [];
      if (destroyed) return;
      const names = new Set(list.map(w => w.name));
      for (const n of [...deletedLocally]) if (!names.has(n)) deletedLocally.delete(n);
      workloads = list.filter(w => !deletedLocally.has(w.name)).sort((a, b) => a.name.localeCompare(b.name));
      for (const n of Object.keys(rows)) if (!names.has(n)) delete rows[n];
      // A confirmation whose workload vanished externally is void: close the modal.
      if (deleteTarget !== undefined && !names.has(deleteTarget)) deleteTarget = undefined;
      // Selection must never outlive the workload it points at.
      if (selected.size) {
        const present = new Set(workloads.map(w => w.name));
        const pruned = new Set([...selected].filter(n => present.has(n)));
        if (pruned.size !== selected.size) selected = pruned;
      }
      bannerError = undefined;
      loaded = true;
    } catch (e) {
      const n = errName(e);
      if (n === 'ToolHiveConnectionError' || n === 'ToolHiveApiError') {
        bannerError = e as Error;
      } else if (n !== 'ToolHiveNoServerError' && (!loaded || errMsg(e) === 'Timeout')) {
        // Untyped (e.g. the RPC layer's own Error('Timeout')): on first load an empty list would be a
        // false "no servers" claim, and a timeout means the server is not answering; show the banner.
        bannerError = { name: n ?? 'Error', message: errMsg(e) };
      }
      // ToolHiveNoServerError (and untyped errors after a successful load): suppressed, next poll decides.
    }
  } finally {
    // Stay in "Loading…" until something truthful is known (data, an error banner, or no server).
    if (loaded || bannerError || serverInfo?.mode === 'none') loading = false;
    refreshing = false;
  }
}

onMount(() => {
  toolhiveClient
    .getConfiguration('toolhive')
    .then(cfg => {
      connectOnly = !!cfg?.connectOnly;
    })
    .catch(() => undefined);
  void refresh();
  timer = setInterval(() => {
    if (bannerError) return; // paused while the connection banner shows
    void refresh();
  }, POLL_MS);
});
onDestroy(() => {
  destroyed = true;
  errorTimers.forEach(clearTimeout);
  errorTimers.clear();
  if (timer) clearInterval(timer);
});

async function recover() {
  if (recovering) return;
  recovering = true;
  recoverError = undefined;
  try {
    await toolhiveClient.startServer();
    let ok = false;
    let last: ServerInfo | undefined;
    let consecutiveRpcFailures = 0;
    const deadline = Date.now() + RECOVER_MAX_MS;
    while (!destroyed && Date.now() < deadline) {
      await sleep(RECOVER_POLL_MS);
      try {
        last = await toolhiveClient.getServerInfo();
        consecutiveRpcFailures = 0;
      } catch (e) {
        consecutiveRpcFailures++;
        if (consecutiveRpcFailures >= RECOVER_MAX_CONSECUTIVE_RPC_FAILURES) {
          recoverError = errMsg(e);
          break;
        }
        continue;
      }
      const transitioning = last?.installState === 'downloading' || last?.installState === 'verifying';
      if (last && last.mode !== 'none' && !transitioning) {
        ok = true;
        break;
      }
      // Attempt finished without a server: report now instead of polling forever.
      if (last?.mode === 'none' && !last.starting && !transitioning) break;
    }
    if (ok) {
      bannerError = undefined;
      await refresh();
    } else {
      const latestInfo = last ?? serverInfo;
      serverInfo = latestInfo?.starting ? { ...latestInfo, starting: undefined } : latestInfo;
      recoverError ??=
        last?.lastError ??
        last?.installError ??
        (last?.starting ? 'Could not confirm server startup within 60 seconds.' : 'Server did not start in time.');
    }
  } catch (e) {
    recoverError = errMsg(e);
  } finally {
    recovering = false;
  }
}

async function runAction(name: string, fn: () => Promise<unknown>) {
  patchRow(name, { busy: true, error: undefined });
  try {
    await fn();
    void refresh();
  } catch (e) {
    setRowError(name, errMsg(e));
  } finally {
    if (rows[name]) patchRow(name, { busy: false });
  }
}

function markDeleted(name: string) {
  deletedLocally.add(name);
  workloads = workloads.filter(w => w.name !== name);
  delete rows[name];
  if (selected.has(name)) selected = new Set([...selected].filter(n => n !== name));
}

const isNotFound = (e: unknown): boolean =>
  errName(e) === 'ToolHiveApiError' && (e as { status?: number }).status === 404;

async function confirmDelete(name: string) {
  patchRow(name, { deleting: true, error: undefined });
  try {
    const res = await toolhiveClient.deleteWorkload(name);
    if (res?.stopIssued === false) {
      // Already stopped: the backend issued the DELETE itself. Nothing to wait for.
      markDeleted(name);
      return;
    }
    const start = Date.now();
    while (!destroyed && Date.now() - start < DELETE_MAX_MS) {
      await sleep(DELETE_POLL_MS);
      if (destroyed) return;
      if (!workloads.some(w => w.name === name)) return; // vanished externally: nothing left to do
      let status: string;
      try {
        ({ status } = await toolhiveClient.getWorkloadStatus(name));
      } catch (e) {
        if (isNotFound(e)) {
          markDeleted(name); // already gone
          return;
        }
        throw e;
      }
      if (status === 'stopped') {
        try {
          await toolhiveClient.finalizeDelete(name);
        } catch (e) {
          if (!isNotFound(e)) throw e;
        }
        markDeleted(name);
        return;
      }
    }
    if (!destroyed && rows[name]) {
      patchRow(name, { deleting: false });
      setRowError(name, new ToolHiveDeleteTimeoutError(name).message, 0);
    }
  } catch (e) {
    if (rows[name]) {
      patchRow(name, { deleting: false });
      setRowError(name, errMsg(e));
    }
  }
}

function go(e: Event, href: string) {
  e.preventDefault();
  router.goto(href);
}

const locked = (r: RowState): boolean => Boolean(r.busy) || Boolean(r.deleting);
const noServer = $derived(serverInfo?.mode === 'none');
const serverStarting = $derived(noServer && Boolean(serverInfo?.starting));
const failedCreates = $derived((serverInfo?.creates ?? []).filter(c => c.state === 'failed'));
const pendingCreates = $derived(
  (serverInfo?.creates ?? []).filter(c => c.state === 'creating' && !workloads.some(w => w.name === c.name)),
);
// H1-A background edits: unlike creates, an edited workload EXISTS throughout the edit, so the
// pending banner keys on the state alone — it covers the image-pull phase until the entry drops
// at acceptance (then the row's starting → running poll takes over).
const failedEdits = $derived((serverInfo?.edits ?? []).filter(e => e.state === 'failed'));
const pendingEdits = $derived((serverInfo?.edits ?? []).filter(e => e.state === 'editing'));

async function dismissCreate(name: string) {
  if (serverInfo?.creates) serverInfo = { ...serverInfo, creates: serverInfo.creates.filter(c => c.name !== name) };
  await toolhiveClient.dismissCreate(name).catch(() => undefined);
}

async function dismissEdit(name: string) {
  if (serverInfo?.edits) serverInfo = { ...serverInfo, edits: serverInfo.edits.filter(e => e.name !== name) };
  await toolhiveClient.dismissEdit(name).catch(() => undefined);
}

// --- Table derivations -------------------------------------------------------------------
const query = $derived(parseServerQuery(searchValue));
const groups = $derived(
  [...new Set(workloads.map(w => w.group).filter((g): g is string => typeof g === 'string' && g.length > 0))].sort(
    (a, b) => a.localeCompare(b),
  ),
);
const visible = $derived(
  sortWorkloads(
    filterWorkloads(workloads, {
      status: query.status,
      type: typeFilter,
      group: groupFilter,
      text: query.text,
    }),
    sortBy,
    sortDir,
  ),
);
const selectedVisibleCount = $derived(visible.filter(w => selected.has(w.name)).length);
const allVisibleSelected = $derived(visible.length > 0 && selectedVisibleCount === visible.length);
const someVisibleSelected = $derived(selectedVisibleCount > 0 && selectedVisibleCount < visible.length);
const eligibleSelection = $derived(bulkStartEligible(workloads, selected));

// Mockup fidelity: only the shared WARNING_STATUSES render in the warning tone; auth_retrying is
// automatic recovery in progress and deliberately stays muted, exactly as the mockup styles it.
const isWarningStatus = (status: string): boolean => WARNING_STATUSES.has(status);

const sortableColumns: Array<{ key: SortKey; label: string; className: string }> = [
  { key: 'name', label: 'Name', className: 'col-name' },
  { key: 'source', label: 'Type', className: 'col-type source-col' },
  { key: 'group', label: 'Group', className: 'col-group secondary-col' },
  { key: 'image', label: 'Image / upstream', className: 'col-image secondary-col' },
];

/** The ▲/▼/↕ mark each column header shows (mockup). */
function sortMark(key: SortKey): string {
  if (sortBy !== key) return '↕';
  return sortDir === 'asc' ? '▲' : '▼';
}

/** aria-sort for each column header. */
function ariaSortFor(key: SortKey): 'ascending' | 'descending' | 'none' {
  if (sortBy !== key) return 'none';
  return sortDir === 'asc' ? 'ascending' : 'descending';
}

// --- Table handlers -----------------------------------------------------------------------
function clearSelection() {
  selected = new Set();
}

function onSearchInput(e: Event) {
  const input = e.currentTarget as HTMLInputElement;
  const q = parseServerQuery(input.value);
  // Contradictory tokens normalize to the last one (mockup behavior).
  searchValue =
    q.statusCount > 1 ? [q.text, q.status === 'all' ? '' : `is:${q.status}`].filter(Boolean).join(' ') : input.value;
  clearSelection();
}

function setStatusFilter(status: StatusFilter) {
  searchValue = searchValueForStatus(searchValue, status);
  clearSelection();
}

function onFilterChange() {
  clearSelection();
}

function onSort(key: SortKey) {
  if (sortBy === key) {
    sortDir = sortDir === 'asc' ? 'desc' : 'asc';
  } else {
    sortBy = key;
    sortDir = 'asc';
  }
}

function onSelectAllChange(e: Event) {
  const checked = (e.currentTarget as HTMLInputElement).checked;
  const next = new Set(selected);
  for (const w of visible) {
    if (checked) next.add(w.name);
    else next.delete(w.name);
  }
  selected = next;
}

function onSelectRowChange(e: Event, name: string) {
  const checked = (e.currentTarget as HTMLInputElement).checked;
  const next = new Set(selected);
  if (checked) next.add(name);
  else next.delete(name);
  selected = next;
}

function clearTextFilter() {
  // Clearing removes ordinary text but preserves the chosen status filter (mockup behavior).
  searchValue = query.status === 'all' ? '' : `is:${query.status}`;
}

function requestDelete(name: string) {
  // H1-C: picking Delete unmounts the ⋮ menu's focused menu item, which would strand
  // keyboard focus on <body>. Focus the row's ⋮ trigger BEFORE the modal mounts so the
  // modal's dialogFocus capture records it and every close path (Confirm, Cancel,
  // Escape) restores focus there.
  document
    .querySelector(`[data-testid="workload-row"][data-name="${CSS.escape(name)}"]`)
    ?.querySelector<HTMLElement>('button[aria-haspopup="menu"]')
    ?.focus();
  deleteTarget = name;
  patchRow(name, { error: undefined });
}

/** Cancel (and Escape) close the modal; the row keeps its actions untouched. */
function cancelDelete(): void {
  deleteTarget = undefined;
}

/** Confirm hands the row to the delete flow; unmounting the modal restores focus. */
function confirmPendingDelete(): void {
  const name = deleteTarget;
  if (name === undefined) return;
  deleteTarget = undefined;
  void confirmDelete(name);
}

// --- Bulk start (F2) ------------------------------------------------------------------------
/** Preview dialog state: the eligible targets plus the selected-but-ineligible rows. */
interface BulkStartPreview {
  /** Eligible workloads (every selected workload except running/starting), snapshot at open time. */
  targets: Workload[];
  /** Selected rows skipped because they are already running or starting. */
  skipped: Workload[];
}

/** One bulk-start run: in flight until `results` lands; the run id guards late resolutions. */
interface BulkStartRun {
  /** Monotonic id: comparable through the $state proxy, unlike object identity. */
  id: number;
  targets: Workload[];
  results?: BulkStartResult[];
}

let bulkRunSeq = 0;
let bulkPreview = $state<BulkStartPreview | undefined>();
let bulkRun = $state<BulkStartRun | undefined>();
const bulkStartInFlight = $derived(bulkRun !== undefined && bulkRun.results === undefined);

/** The default onBulkStart: open the preview dialog with the eligibility split (F2-01). */
function openBulkStartPreview(targets: Workload[]) {
  // The trigger is disabled at zero eligible rows; guard the hook anyway (selection of
  // ineligible rows is skipped, never blocked).
  if (targets.length === 0) return;
  const eligible = new Set(targets.map(t => t.name));
  const skipped = workloads.filter(w => selected.has(w.name) && !eligible.has(w.name));
  bulkPreview = { targets, skipped };
}

/** Cancel restores the pre-dialog state: the selection was never touched. */
function cancelBulkStart() {
  bulkPreview = undefined;
}

/** One confirm, no second confirmation: issue the bulk call and show the per-item outcomes (F2-02). */
async function confirmBulkStart() {
  const targets = bulkPreview?.targets;
  bulkPreview = undefined;
  if (!targets?.length) return;
  const id = ++bulkRunSeq;
  bulkRun = { id, targets };
  try {
    const results = await toolhiveClient.bulkStartWorkloads(targets.map(t => t.name));
    // Ignore late resolutions of a dismissed (or replaced) run.
    if (bulkRun?.id === id) bulkRun = { id, targets, results };
    // ACCEPTED ≠ RUNNING: never wait for or infer success — the poll observes starting → running.
    void refresh();
  } catch (e) {
    // Whole-call rejection (e.g. the ToolHiveNoServerError envelope when no server is
    // available): surface it through the existing error banner, like other RPC errors.
    if (bulkRun?.id === id) bulkRun = undefined;
    bannerError = e instanceof Error ? e : { name: errName(e) ?? 'Error', message: errMsg(e) };
  }
}

function dismissBulkStart() {
  bulkRun = undefined;
}

// A selected group that no longer exists (e.g. its last workload was deleted) falls back to All.
$effect(() => {
  if (groupFilter !== 'all' && !groups.includes(groupFilter)) groupFilter = 'all';
});
</script>

<div class="thv-page">
  {#if serverInfo?.versionBelowFloor && !versionDismissed}
    <div role="status" class="thv-card thv-alert-warning flex items-center gap-3 p-3">
      <div class="flex-1">
        ToolHive {serverInfo.thvVersion ?? ''} is older than the supported minimum (v0.79.0). Some features may not work.
      </div>
      <button
        type="button"
        class="thv-button"
        aria-label="Dismiss version warning"
        onclick={() => {
          dismissVersionWarning();
          versionDismissed = true;
        }}>Dismiss</button>
    </div>
  {/if}

  <div class="flex items-center justify-between gap-3 flex-wrap">
    <h1 class="text-2xl font-semibold outline-none" use:focusHeading>MCP Servers</h1>
    <div class="actions">
      <button
        type="button"
        class="thv-button"
        data-testid="start-selected"
        disabled={eligibleSelection.length === 0 || bulkStartInFlight}
        onclick={() => onBulkStart(eligibleSelection)}>
        Start selected ({eligibleSelection.length})
      </button>
      <button
        type="button"
        class="thv-button thv-button-primary"
        disabled={noServer || recovering}
        onclick={() => (addOpen = true)}>Add server <span aria-hidden="true">▾</span></button>
    </div>
  </div>

  {#each failedCreates as c (c.name)}
    <div role="alert" data-testid="create-error" class="thv-card thv-alert-error flex items-center gap-3 p-3">
      <div class="flex-1">
        <div class="font-semibold" data-alert-title>Could not create {c.name}</div>
        <div class="text-sm opacity-80">{c.error ?? 'Unknown error'}</div>
      </div>
      <button
        type="button"
        class="thv-button"
        aria-label="Dismiss create error for {c.name}"
        onclick={() => dismissCreate(c.name)}>Dismiss</button>
    </div>
  {/each}
  {#each pendingCreates as c (c.name)}
    <div role="status" data-testid="create-pending" class="thv-card flex items-center gap-2 p-3">
      <StatusBadge status="starting" /> Creating {c.name}… pulling the image can take a few minutes.
    </div>
  {/each}

  {#each failedEdits as e (e.name)}
    <div role="alert" data-testid="edit-error" class="thv-card thv-alert-error flex items-center gap-3 p-3">
      <div class="flex-1">
        <div class="font-semibold" data-alert-title>Could not edit {e.name}</div>
        <div class="text-sm opacity-80">{e.error ?? 'Unknown error'}</div>
      </div>
      <button
        type="button"
        class="thv-button"
        aria-label="Dismiss edit error for {e.name}"
        onclick={() => dismissEdit(e.name)}>Dismiss</button>
    </div>
  {/each}
  {#each pendingEdits as e (e.name)}
    <div role="status" data-testid="edit-pending" class="thv-card flex items-center gap-2 p-3">
      <StatusBadge status="starting" /> Editing {e.name}… pulling an uncached image can take a few minutes.
    </div>
  {/each}

  {#if serverStarting && !recovering}
    <div class="thv-card flex flex-col items-center gap-3 p-8 text-center" data-testid="server-starting">
      <div role="status" class="text-lg font-semibold">Starting ToolHive server…</div>
    </div>
  {:else if noServer}
    <div class="thv-card flex flex-col items-center gap-3 p-8 text-center" data-testid="no-server">
      {#if serverInfo?.reason === 'runtime-unavailable'}
        <div class="text-lg font-semibold">ToolHive can't reach a container runtime</div>
        <ol class="list-decimal pl-5 text-left text-sm text-[var(--thv-muted)]">
          <li>Open Podman Desktop's Resources tab and confirm the Podman machine shows "Running".</li>
          <li>
            If you just started Podman Desktop or restarted the machine, wait a few seconds — it can take a moment to
            become reachable.
          </li>
          <li>Click Start server below to retry.</li>
        </ol>
      {:else}
        <div class="text-lg font-semibold">ToolHive server is not running</div>
      {/if}
      {#if serverInfo?.lastError}<div class="text-sm text-[var(--thv-muted)]">{serverInfo.lastError}</div>{/if}
      {#if recoverError}<div role="alert" class="thv-error-text text-sm">{recoverError}</div>{/if}
      <button type="button" class="thv-button thv-button-primary" disabled={recovering} onclick={recover}
        >{recovering ? 'Starting…' : 'Start server'}</button>
      {#if serverInfo?.noBinary}
        <a href="/settings" class="underline" onclick={e => go(e, '/settings')}>Open Settings to install thv</a>
      {/if}
    </div>
  {:else if bannerError}
    <ErrorBanner
      error={bannerError}
      onRetry={recover}
      pending={recovering}
      retryLabel={connectOnly ? 'Start server' : 'Retry'}
      pendingLabel={connectOnly ? 'Starting…' : 'Retrying…'} />
    {#if recoverError}<div role="alert" class="thv-error-text text-sm">{recoverError}</div>{/if}
  {:else if loading}
    <div class="srv-table-frame">
      <table class="srv-table" aria-label="MCP servers" aria-busy="true">
        <thead>
          <tr>
            <th class="selection-heading"></th>
            {#each sortableColumns as col (col.key)}
              <th class={col.className}>{col.label}</th>
            {/each}
            <th class="actions-heading">Actions</th>
          </tr>
        </thead>
        <tbody>
          <tr><td colspan="6"><div role="status">Loading MCP servers…</div></td></tr>
        </tbody>
      </table>
    </div>
  {:else if workloads.length === 0}
    {#if !pendingCreates.length}
      <div class="thv-card flex flex-col items-center gap-3 p-8 text-center" data-testid="no-workloads">
        <div class="text-lg font-semibold">No MCP servers running yet</div>
        <div class="text-sm opacity-80">Pick one from the registry to get started.</div>
        <button type="button" class="thv-button thv-button-primary" onclick={() => router.goto('/registry')}
          >Browse registry</button>
      </div>
    {/if}
  {:else}
    <div class="toolbar">
      <div class="toolbar-left">
        <input
          type="search"
          aria-label="Search MCP servers"
          placeholder="Search..."
          value={searchValue}
          oninput={onSearchInput} />
        <label class="small muted">
          Type
          <select bind:value={typeFilter} onchange={onFilterChange}>
            <option value="all">All types</option>
            <option value="local">Local container</option>
            <option value="remote">Remote</option>
          </select>
        </label>
        <label class="small muted">
          Group
          <select bind:value={groupFilter} onchange={onFilterChange}>
            <option value="all">All groups</option>
            {#each groups as g (g)}
              <option value={g}>{g}</option>
            {/each}
          </select>
        </label>
        {#if canManageGroups}
          <button type="button" class="thv-link" data-testid="manage-groups" onclick={() => (groupsOpen = true)}
            >Manage groups</button>
        {/if}
      </div>
      <span class="small muted" data-testid="selection-count" aria-live="polite" hidden={selected.size === 0}
        >{selected.size} selected</span>
    </div>

    {#if bulkRun}
      <BulkStartFeedback targets={bulkRun.targets} results={bulkRun.results} onDismiss={dismissBulkStart} />
    {/if}

    <div class="filters" role="group" aria-label="Server status filters">
      {#each STATUS_FILTERS as f (f)}
        <button type="button" class="tab" aria-pressed={query.status === f} onclick={() => setStatusFilter(f)}
          >{STATUS_FILTER_LABELS[f]}</button>
      {/each}
    </div>

    <div class="srv-table-frame">
      <table class="srv-table" aria-label="MCP servers">
        <thead>
          <tr>
            <th class="selection-heading">
              <input
                type="checkbox"
                class="select-box"
                aria-label="Select all visible MCP servers"
                checked={allVisibleSelected}
                indeterminate={someVisibleSelected}
                disabled={visible.length === 0}
                onchange={onSelectAllChange} />
            </th>
            {#each sortableColumns as col (col.key)}
              <th class={col.className} aria-sort={ariaSortFor(col.key)}>
                <button
                  type="button"
                  class="sort-button"
                  aria-label="Sort by {col.key}; currently {sortBy === col.key ? sortDir : 'unsorted'}"
                  onclick={() => onSort(col.key)}>
                  {col.label}
                  <span class="sort-mark" aria-hidden="true">{sortMark(col.key)}</span>
                </button>
              </th>
            {/each}
            <th class="actions-heading">Actions</th>
          </tr>
        </thead>
        <tbody>
          {#each visible as w (w.name)}
            {@const row = rows[w.name] ?? {}}
            <tr data-testid="workload-row" data-name={w.name}>
              <td class="selection-cell">
                <input
                  type="checkbox"
                  class="select-box"
                  aria-label="Select server {w.name}"
                  checked={selected.has(w.name)}
                  onchange={e => onSelectRowChange(e, w.name)} />
              </td>
              <td class="name-cell">
                <a class="server-name" href="/workloads/{w.name}" onclick={e => go(e, `/workloads/${w.name}`)}
                  >{w.name}</a>
                <span class="status-row">
                  {#if row.deleting}
                    <span class="status" data-testid="row-deleting">Deleting…</span>
                  {:else}
                    <span class="status {isWarningStatus(w.status) ? 'warning' : ''}" data-testid="row-status"
                      >{formatStatus(w.status)}</span>
                    {#if w.status_context}
                      <StatusInfo name={w.name} status={w.status} context={w.status_context} />
                    {/if}
                  {/if}
                </span>
              </td>
              <td class="source-col">{workloadType(w)}</td>
              <td class="secondary-col"><span class="badge">{w.group ?? ''}</span></td>
              <td class="secondary-col">
                <span class="truncate" title={workloadImage(w)}>{workloadImage(w)}</span>
              </td>
              <td class="actions-cell">
                <div class="row-actions">
                  {#if w.status === 'stopped'}
                    <button
                      type="button"
                      class="icon-button"
                      aria-label="Start {w.name}"
                      title="Start {w.name}"
                      disabled={locked(row)}
                      onclick={() => runAction(w.name, () => toolhiveClient.startWorkload(w.name))}>
                      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 3 10 7-10 7Z"></path></svg>
                    </button>
                  {:else}
                    <button
                      type="button"
                      class="icon-button"
                      aria-label="Stop {w.name}"
                      title="Stop {w.name}"
                      disabled={locked(row)}
                      onclick={() => runAction(w.name, () => toolhiveClient.stopWorkload(w.name))}>
                      <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="4" y="4" width="12" height="12"></rect></svg>
                    </button>
                  {/if}
                  <button
                    type="button"
                    class="icon-button"
                    aria-label="Restart server {w.name}"
                    title="Restart server {w.name}"
                    disabled={locked(row) || w.status === 'stopped'}
                    onclick={() => runAction(w.name, () => toolhiveClient.restartWorkload(w.name))}>
                    <svg viewBox="0 0 20 20" aria-hidden="true">
                      <path d="M16 7a6.5 6.5 0 1 0 .3 5M16 3v4h-4"></path>
                    </svg>
                  </button>
                  <RowMenu
                    name={w.name}
                    onDelete={() => requestDelete(w.name)}
                    onEdit={canEditWorkload ? () => openEdit(w) : undefined}
                    onOpenContainer={w.remote === true
                      ? undefined
                      : view => runAction(w.name, () => toolhiveClient.openContainerView(w.name, view))} />
                </div>
              </td>
            </tr>
            {#if row.error}
              <tr>
                <td colspan="6">
                  <div role="alert" class="thv-error-text row-error" data-testid="row-error">
                    {row.error}
                    <button
                      type="button"
                      class="row-error-dismiss"
                      aria-label="Dismiss error for {w.name}"
                      onclick={() => patchRow(w.name, { error: undefined })}>×</button>
                  </div>
                </td>
              </tr>
            {/if}
          {/each}
        </tbody>
      </table>
    </div>

    {#if visible.length === 0}
      <div class="callout" data-testid="filter-empty">
        {#if query.text}
          <strong>No matching MCP servers.</strong>
          <button type="button" class="thv-link" onclick={clearTextFilter}>Clear filter</button>
        {:else if query.status === 'all'}
          No MCP servers match the selected filters.
        {:else}
          No {STATUS_FILTER_EMPTY_LABELS[query.status]} MCP servers.
        {/if}
      </div>
    {/if}
  {/if}

  {#if addOpen}
    <AddServerDialog
      onClose={() => (addOpen = false)}
      onContinue={image => {
        addOpen = false;
        onAddServer({ image });
      }} />
  {/if}

  {#if bulkPreview}
    <BulkStartDialog
      targets={bulkPreview.targets}
      skipped={bulkPreview.skipped}
      onConfirm={confirmBulkStart}
      onCancel={cancelBulkStart} />
  {/if}

  {#if editTarget}
    <EditConfigurationDialog
      name={editTarget.name}
      status={editTarget.status}
      onClose={closeEdit}
      onSubmitted={editSubmitted} />
  {/if}

  {#if deleteTarget !== undefined}
    <DeleteConfirmDialog name={deleteTarget} onConfirm={confirmPendingDelete} onCancel={cancelDelete} />
  {/if}

  {#if groupsOpen}
    <GroupsDialog workloads={workloads} onClose={() => (groupsOpen = false)} onChanged={() => void refresh()} />
  {/if}
</div>
