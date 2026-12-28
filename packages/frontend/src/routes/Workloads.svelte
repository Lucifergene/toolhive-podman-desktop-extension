<style>
.workloads-page {
  flex: 1;
  min-height: 0;
}

.actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

/* Control strip (NavPage `tabs` region): toolbar + bulk feedback + status
     filters. The region itself carries the bottom border. */
.table-controls {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: calc(100% + 16px);
  margin: 0 -8px;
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

/* Width home for the library Input-based search field (mockup: 288px). */
.search-wrap {
  width: 288px;
  max-width: 100%;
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
  /* R06: the 4px reference rhythm — the off-rhythm 5px custom gap is
     retired (the library tab buttons' own geometry is untouched). */
  gap: 4px;
  overflow: auto;
  /* R07: with no vertical padding the scroll box's clip edge sat exactly on
     the 28px filter buttons, so the 2px outline + 2px offset above and below
     a focused filter could not paint (both horizontal ring edges lost).
     The 4px vertical padding is the same clip-axis runway the Settings and
     detail tab rows carry; the -4px vertical margin keeps the row's visual
     position and surrounding 8px-gap rhythm unchanged, so the native
     selected underline, status filtering and horizontal overflow behave
     exactly as before. */
  padding: 4px 8px;
  margin: -4px 0;
}

.filter-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 12px;
  padding: 32px 20px;
  text-align: center;
}

.filter-empty h2 {
  font-size: 16px;
  font-weight: 400;
}

/* NavPage renders the scrolling content region unpadded; the page body keeps
     the locked mockup side/bottom rhythm. */
.page-content {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-height: 100%;
  padding-bottom: 1.25rem;
}

.page-content > :global(.thv-card),
.page-content > :global([role='alert']) {
  margin-inline: 20px;
}
</style>

<script lang="ts">
import { onDestroy, onMount } from 'svelte';
import { router } from 'tinro';
import type { BulkStartResult, ServerInfo, Workload } from '/@shared/src/types';
import { ToolHiveDeleteTimeoutError } from '/@shared/src/types';
import { Button, Input, NavPage } from '@podman-desktop/ui-svelte';
import { toolhiveClient } from '../api/client';
import AddServerDialog from '../lib/AddServerDialog.svelte';
import BulkStartDialog from '../lib/BulkStartDialog.svelte';
import BulkStartFeedback from '../lib/BulkStartFeedback.svelte';
import DeleteConfirmDialog from '../lib/DeleteConfirmDialog.svelte';
import EditConfigurationDialog from '../lib/EditConfigurationDialog.svelte';
import GroupsDialog from '../lib/GroupsDialog.svelte';
import ServersTable from '../lib/serverTableAdapter.svelte';
import type { ServerRowState, ServerTableContext } from '../lib/serverTableContext';
import StatusBadge from '../lib/StatusBadge.svelte';
import McpServerIcon from '../lib/McpServerIcon.svelte';
import ErrorBanner from '../lib/ErrorBanner.svelte';
import { dismissVersionWarning, isVersionWarningDismissed } from '../lib/session';
import {
  STATUS_FILTERS,
  STATUS_FILTER_EMPTY_LABELS,
  STATUS_FILTER_LABELS,
  bulkStartEligible,
  filterWorkloads,
  parseServerQuery,
  searchValueForStatus,
  sortWorkloads,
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
let rows = $state<Record<string, ServerRowState>>({});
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

function patchRow(name: string, patch: Partial<ServerRowState>) {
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
const eligibleSelection = $derived(bulkStartEligible(workloads, selected));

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

function onSelectAllChange(checked: boolean) {
  const next = new Set(selected);
  for (const w of visible) {
    if (checked) next.add(w.name);
    else next.delete(w.name);
  }
  selected = next;
}

function onSelectRowChange(checked: boolean, name: string) {
  const next = new Set(selected);
  if (checked) next.add(name);
  else next.delete(name);
  selected = next;
}

function clearFilters() {
  searchValue = '';
  typeFilter = 'all';
  groupFilter = 'all';
  clearSelection();
}

function requestDelete(name: string) {
  // H1-C: picking Delete unmounts the ⋮ menu's focused menu item, which would strand
  // keyboard focus on <body>. Focus the row's ⋮ trigger BEFORE the modal mounts so the
  // library Modal's instantiation-time focus capture records it and every close path
  // (Confirm, Cancel, Escape) restores focus there. The library Table's rows carry the
  // workload name as their accessible name (no data-testid passthrough).
  document
    .querySelector(`[role="row"][aria-label="${CSS.escape(name)}"]`)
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

// --- Servers table adapter wiring ------------------------------------------------------------
// Built once: every callback closes over this component's live state, so the stable
// references stay valid for the whole route lifetime (serverTableContext.ts).
function clientForAction(action: 'start' | 'stop' | 'restart') {
  if (action === 'start') return toolhiveClient.startWorkload;
  if (action === 'stop') return toolhiveClient.stopWorkload;
  return toolhiveClient.restartWorkload;
}

const tableContext: ServerTableContext = {
  navigate: href => router.goto(href),
  toggleRow: (checked, name) => onSelectRowChange(checked, name),
  runAction: (name, action) => {
    const fn = clientForAction(action);
    void runAction(name, () => fn(name));
  },
  requestDelete,
  openEdit: name => {
    const target = workloads.find(w => w.name === name);
    if (target) openEdit(target);
  },
  openContainerView: (name, view) => void runAction(name, () => toolhiveClient.openContainerView(name, view)),
  dismissError: name => patchRow(name, { error: undefined }),
};

// The control strip (search + filters) renders only for the populated-table state;
// the other states own the whole content region.
const showControls = $derived(!noServer && !bannerError && !loading && workloads.length > 0);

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

/**
 * Svelte action: move focus to the page heading when the route mounts (a11y baseline:
 * focus follows route changes). NavPage owns the h1 element, so the action focuses the
 * heading inside the wrapper instead of attaching to it directly (focusHeading's twin).
 */
function focusPageHeading(node: HTMLElement): void {
  const heading = node.querySelector('h1');
  if (heading instanceof HTMLElement) {
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}
</script>

<div class="workloads-page" {@attach focusPageHeading}>
  <NavPage title="MCP Servers" searchEnabled={false}>
    {#snippet additionalActions()}
      <div class="actions">
        <button
          type="button"
          class="thv-button"
          data-testid="start-selected"
          disabled={eligibleSelection.length === 0 || bulkStartInFlight}
          onclick={() => onBulkStart(eligibleSelection)}>
          Start selected ({eligibleSelection.length})
        </button>
        <Button type="primary" disabled={noServer || recovering} onclick={() => (addOpen = true)}
          >Add server <span aria-hidden="true">▾</span></Button>
      </div>
    {/snippet}

    {#snippet tabs()}
      {#if showControls}
        <div class="table-controls">
          <div class="toolbar">
            <div class="toolbar-left">
              <div class="search-wrap">
                <Input
                  type="search"
                  aria-label="Search MCP servers"
                  placeholder="Search..."
                  value={searchValue}
                  oninput={onSearchInput}
                  clearable>
                  {#snippet left()}
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      class="w-4 h-4 mx-1 text-(--pd-input-field-icon)"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      role="img">
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
                    </svg>
                  {/snippet}
                </Input>
              </div>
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
              <!-- VP-F: filter-tab/filter-tab-active carry the accent-selected /
                   transparent-unselected underline from app.css; aria-pressed
                   remains the semantic selected state. -->
              <Button
                type="tab"
                selected={query.status === f}
                pressed={query.status === f}
                class="filter-tab {query.status === f ? 'filter-tab-active' : ''}"
                onclick={() => setStatusFilter(f)}>{STATUS_FILTER_LABELS[f]}</Button>
            {/each}
          </div>
        </div>
      {/if}
    {/snippet}

    {#snippet content()}
      <div class="page-content">
        {#if serverInfo?.versionBelowFloor && !versionDismissed}
          <div role="status" class="thv-card thv-alert-warning flex items-center gap-3 p-3">
            <div class="flex-1">
              ToolHive {serverInfo.thvVersion ?? ''} is older than the supported minimum (v0.79.0). Some features may not
              work.
            </div>
            <Button
              type="secondary"
              aria-label="Dismiss version warning"
              onclick={() => {
                dismissVersionWarning();
                versionDismissed = true;
              }}>Dismiss</Button>
          </div>
        {/if}

        {#each failedCreates as c (c.name)}
          <div role="alert" data-testid="create-error" class="thv-card thv-alert-error flex items-center gap-3 p-3">
            <div class="flex-1">
              <div class="font-semibold" data-alert-title>Could not create {c.name}</div>
              <div class="text-sm opacity-80">{c.error ?? 'Unknown error'}</div>
            </div>
            <Button
              type="secondary"
              aria-label="Dismiss create error for {c.name}"
              onclick={() => dismissCreate(c.name)}>Dismiss</Button>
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
                  If you just started Podman Desktop or restarted the machine, wait a few seconds — it can take a moment
                  to become reachable.
                </li>
                <li>Click Start server below to retry.</li>
              </ol>
            {:else}
              <div class="text-lg font-semibold">ToolHive server is not running</div>
            {/if}
            {#if serverInfo?.lastError}<div class="text-sm text-[var(--thv-muted)]">{serverInfo.lastError}</div>{/if}
            {#if recoverError}<div role="alert" class="thv-error-text text-sm">{recoverError}</div>{/if}
            <Button type="primary" disabled={recovering} onclick={recover}
              >{recovering ? 'Starting…' : 'Start server'}</Button>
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
          <ServersTable
            loading
            visible={visible}
            selected={selected}
            rowStates={rows}
            sortBy={sortBy}
            sortDir={sortDir}
            onSort={onSort}
            onToggleAll={onSelectAllChange}
            onToggleRow={onSelectRowChange}
            canEdit={canEditWorkload}
            context={tableContext} />
        {:else if workloads.length === 0}
          {#if !pendingCreates.length}
            <div class="thv-card flex flex-col items-center gap-3 p-8 text-center" data-testid="no-workloads">
              <div class="text-lg font-semibold">No MCP servers running yet</div>
              <div class="text-sm opacity-80">Pick one from the registry to get started.</div>
              <Button type="primary" onclick={() => router.goto('/registry')}>Browse registry</Button>
            </div>
          {/if}
        {:else}
          <ServersTable
            visible={visible}
            selected={selected}
            rowStates={rows}
            sortBy={sortBy}
            sortDir={sortDir}
            onSort={onSort}
            onToggleAll={onSelectAllChange}
            onToggleRow={onSelectRowChange}
            canEdit={canEditWorkload}
            context={tableContext} />
          {#if visible.length === 0}
            <div class="filter-empty" data-testid="filter-empty" role="status">
              <McpServerIcon size={55} />
              <h2>
                {#if query.text}
                  No matching MCP servers.
                {:else if query.status === 'all'}
                  No MCP servers match the selected filters.
                {:else}
                  No {STATUS_FILTER_EMPTY_LABELS[query.status]} MCP servers.
                {/if}
              </h2>
              <p>Try clearing your filters to see all MCP servers.</p>
              <button type="button" class="thv-button" onclick={clearFilters}>Clear filter</button>
            </div>
          {/if}
        {/if}
      </div>
    {/snippet}
  </NavPage>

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
