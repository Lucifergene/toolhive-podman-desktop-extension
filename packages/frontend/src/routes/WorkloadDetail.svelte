<style>
.actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.meta-line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 18px;
  color: var(--thv-muted);
  font-size: 11px;
}

.meta-line .ok {
  color: var(--thv-success);
}

.meta-line .warning {
  color: var(--thv-warning-text);
}

/* R01: the hard-failure status text takes the error tone, distinct from the
   advisory warning tone above. */
.meta-line .error {
  color: var(--thv-danger-text);
}

.filters {
  display: flex;
  overflow: auto;
  /* R02 focus paint clearance: the 2px outline + 2px offset around a focused
     tab must paint inside the scroll box instead of being clipped at its
     edge. The 4px padding provides the runway (exactly outline + offset);
     the -4px margin keeps the tabs' visual position — and therefore the
     D11-measured geometry — unchanged. Scrolling still works: outlines are
     not part of scrollable overflow, and out-of-view tabs clip exactly as
     any scrolled content does. */
  padding: 4px;
  margin: -4px;
  /* R02 remainder: the scroll runway above stops the scroll box from cutting
     the ring, but the ring's bottom stroke still paints below the divider
     shell, where the library's Tab Content surface — an opaque
     --pd-details-bg wrapper rendered as a LATER sibling — covers it. Lift the
     row above that surface so all four ring sides paint across the divider
     (the same complete-ring-across-the-divider outcome the Settings tab shell
     has) without moving the tab-content boundary, the 32px content inset or
     any other D11 geometry. */
  position: relative;
  z-index: 1;
}

/* D11: the native detail-section tab roles (Tab.svelte consumes the
   --pd-tab-* host tokens) — selected text/underline, hover underline on
   unselected tabs only, and the native 16px horizontal text inset
   (anchor px-4 py-2 + wrapper pb-1: 8px text inset, 12px above the 3px
   underline). The buttons keep their local section-switch semantics;
   the accent-colored resource FILTER buttons on the Servers page are a
   different native pattern and stay untouched. Fallbacks are the host's
   light-theme values for the standalone webview. */
.tab {
  border: 0;
  border-bottom: 3px solid transparent;
  background: none;
  color: var(--pd-tab-text, var(--thv-muted));
  padding: 8px 16px 12px;
  white-space: nowrap;
  cursor: pointer;
}

.tab:not([aria-pressed='true']):hover {
  border-bottom-color: var(--pd-tab-hover, transparent);
}

.tab[aria-pressed='true'] {
  border-bottom-color: var(--pd-tab-highlight, var(--thv-accent));
  color: var(--pd-tab-text-highlight, #464649);
}

.toolbar {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
}

.log-search {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1 1 220px;
  min-width: 0;
}

.log-search input {
  flex: 0 1 220px;
  min-width: 0;
  border: 1px solid var(--thv-border);
  border-radius: 4px;
  padding: 3px 8px;
  background: var(--pd-content-bg, transparent);
  color: inherit;
}

.log-match-count {
  font-size: 11px;
  color: var(--thv-muted);
  white-space: nowrap;
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.copy-note {
  font-size: 11px;
  color: var(--thv-success);
}

.copy-note.muted {
  color: var(--thv-muted);
}

.log-toggle {
  display: flex;
  gap: 2px;
  border: 1px solid var(--thv-border);
  border-radius: 5px;
  padding: 2px;
}

.log-toggle button {
  border: 0;
  background: none;
  padding: 4px 9px;
  border-radius: 3px;
  color: var(--thv-muted);
  cursor: pointer;
}

.log-toggle button[aria-pressed='true'] {
  background: color-mix(in srgb, var(--pd-default-text, #777) 12%, transparent);
  color: var(--pd-default-text, inherit);
}

.callout {
  padding: 12px 15px;
  border-left: 2px solid var(--thv-accent);
  background: color-mix(in srgb, var(--pd-default-text, #777) 5%, var(--pd-content-bg, transparent));
  color: var(--thv-muted);
  font-size: 11px;
}

.detail-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

/* Page and DetailsPage ship height-based shells. Give their content region a
   definite flex height and make it the sole scroll region for detail content. */
.detail-page > :global(div) {
  flex: 1;
  min-height: 0;
}

.detail-page :global([aria-label='Tab Content']) {
  flex: 1;
  height: auto;
  min-height: 0;
  overflow: auto;
}

.detail-page :global([aria-label='Tab Content'] > div) {
  height: auto;
  min-height: 100%;
  background: var(--pd-details-bg, #f9fafb);
}

.detail-content {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 32px 20px 20px;
}

/* Both read-only metadata components share a single label/value grid. Their
   content can grow naturally for wrapped URLs, keys and action controls. */
.detail-content :global(.detail-summary .meta),
.detail-content :global(.detail-configuration .meta) {
  grid-template-columns: 160px minmax(0, 1fr);
  column-gap: 12px;
  row-gap: 4px;
  line-height: 18px;
}

@media (max-width: 600px) {
  .detail-content :global(.detail-summary .meta),
  .detail-content :global(.detail-configuration .meta) {
    grid-template-columns: 1fr;
  }
}
</style>

<script lang="ts">
import { onDestroy, onMount } from 'svelte';
import { router } from 'tinro';
import { Button, DetailsPage, Spinner } from '@podman-desktop/ui-svelte';
import type { ServerInfo, Workload, WorkloadConfig } from '/@shared/src/types';
import { toolhiveClient } from '../api/client';
import { queryParam } from '../lib/queryParam';
import { formatStatus, workloadType } from '../lib/serverTable';
import { filterLogLines, statusTone } from '../lib/detailRecovery';
import DetailConfiguration from '../lib/DetailConfiguration.svelte';
import DetailOverview from '../lib/DetailOverview.svelte';
import DetailTools from '../lib/DetailTools.svelte';
import EditConfigurationDialog from '../lib/EditConfigurationDialog.svelte';
import ErrorBanner from '../lib/ErrorBanner.svelte';
import LogViewer from '../lib/LogViewer.svelte';
import ReauthDialog from '../lib/ReauthDialog.svelte';
import StatusTile from '../lib/StatusTile.svelte';

/**
 * Server detail page (F4, locked mockup: docs/design/toolhive-ui/index.html).
 *
 * Four sections per the mockup's detail tabs — Overview, Tools, Configuration, Logs (VP-A
 * restores Tools and Configuration as honest renderings of real payload data). Tools shows
 * the list payload's `tools` FILTER (absent = "no filter configured", never "no tools"):
 * a real inventory would require live MCP introspection the ToolHive API does not expose
 * (payload spike §5/D3 — the mockup's own Tools callout marks its table illustrative).
 * Configuration is a read-only definition list of the run-config echo
 * (`getWorkloadConfig(name)`), rendering env var KEYS and secret REFERENCES only, plus the
 * capability-gated Edit action that opens the edit dialog in place. The Logs toolbar adds
 * the mockup's client-side Search, Copy filtered logs and Refresh controls.
 *
 * `started_at` is never displayed (always the Go zero-time sentinel in list responses —
 * payload spike §4); `created_at` is parsed as RFC 3339 with its captured offset.
 *
 * F5 wires the edit flow here (never in App.svelte): when the `workloadEdit` capability
 * is on, the header's "Edit configuration" button, the Configuration tab's action and the
 * policy-stopped recovery action open the edit dialog in place; the F4 `onEditConfiguration`
 * seam stays as a test override for that handler, but the capability gate always decides
 * rendering.
 *
 * F6 wires the remote re-auth flow the same way: when the `remoteAuth` capability is on,
 * the unauthenticated recovery callout's "Review authentication" button opens the
 * re-auth dialog (restart = re-run authentication, spike §3.4 — ToolHive has NO
 * per-workload re-auth endpoint). An accepted restart closes the dialog and returns to
 * the table, whose poll is the only proof ToolHive re-authenticated (starting → running).
 *
 * PB adds the `?section=logs` deep link: RowMenu's "View logs" navigates here with the
 * param and the Logs section opens directly on mount (see onMount). Plain navigation —
 * StatusInfo's "View details", the back/forward flow — keeps landing on Overview; no
 * other section has a deep-link entry point.
 */
/** Detail sections (mockup tab order: Overview, Tools, Configuration, Logs). */
type Section = 'overview' | 'tools' | 'configuration' | 'logs';
/** Which log payload the logs viewer shows. */
type LogKind = 'logs' | 'proxy';
type UpstreamState = { state: 'pending' } | { state: 'ready'; url: string } | { state: 'unavailable' };

let {
  name,
  onEditConfiguration = undefined,
  onReviewAuthentication = undefined,
}: {
  name: string;
  /**
   * F5 seam override: replaces the built-in edit-dialog handler for the header action
   * when the workloadEdit capability is on. The capability gate alone controls whether
   * the edit entries render.
   */
  onEditConfiguration?: () => void;
  /**
   * F6 seam override: replaces the built-in re-auth dialog for the unauthenticated
   * recovery action when the remoteAuth capability is on. The capability gate alone
   * controls whether the action renders.
   */
  onReviewAuthentication?: () => void;
} = $props();

let section = $state<Section>('overview');
let logKind = $state<LogKind>('logs');
let workload = $state<Workload | undefined>();
let status = $state<string | undefined>();
let serverInfo = $state<ServerInfo | undefined>();
let editing = $state(false);
let reauthOpen = $state(false);
let upstream = $state<UpstreamState>({ state: 'pending' });
let logs = $state('');
let loading = $state(true);
let logsLoading = $state(false);
let error = $state<{ name?: string; message: string } | undefined>();
let logsError = $state<{ name?: string; message: string } | undefined>();
let config = $state<WorkloadConfig | undefined>();
let configLoading = $state(false);
let configError = $state<{ name?: string; message: string } | undefined>();
let logSearch = $state('');
let copiedLogs = $state(false);
let copyLogsFailed = $state(false);
let destroyed = false;
let seq = 0;
let logsSeq = 0;
let configSeq = 0;
let copiedLogsTimer: ReturnType<typeof setTimeout> | undefined;

const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const asBanner = (e: unknown): { name?: string; message: string } =>
  e && typeof e === 'object' && 'message' in e ? (e as Error) : { message: errMsg(e) };

const displayStatus = $derived(status ?? workload?.status ?? '');
/** B3 capability gate: the edit surface is absent unless the server advertises it. */
const canEdit = $derived(serverInfo?.capabilities?.workloadEdit === true);
/** The wired edit entry: the F4 seam override wins over the built-in dialog; the gate always applies. */
const editAction = $derived(canEdit ? (onEditConfiguration ?? openEdit) : undefined);
/** B3 capability gate: the re-auth surface is absent unless the server advertises remote auth. */
const canReauth = $derived(serverInfo?.capabilities?.remoteAuth === true);
/** The wired re-auth entry: the F4 seam override wins over the built-in dialog; the gate always applies. */
const reauthAction = $derived(canReauth ? (onReviewAuthentication ?? openReauth) : undefined);
/** The Logs section's client-side search result — the single source for the viewer AND the copy button. */
const filteredLogs = $derived(filterLogLines(logs, logSearch));
/** True while a search query is active: an empty buffer then means "no matches", not "no logs". */
const logsFiltering = $derived(logSearch.trim() !== '');

function openEdit(): void {
  editing = true;
}
function closeEdit(): void {
  editing = false;
}
/** Kick-off only: close and return to the table, whose edit-pending banner and poll show editing → running. */
function editSubmitted(): void {
  editing = false;
  router.goto('/');
}

function openReauth(): void {
  reauthOpen = true;
}
function closeReauth(): void {
  reauthOpen = false;
}
/**
 * ACCEPTED only: the restart was issued; it re-runs authentication asynchronously. The
 * table's poll is the source of truth for starting → running — never this request alone.
 */
function reauthAccepted(): void {
  reauthOpen = false;
  router.goto('/');
}

/** Capability probe; a failure just keeps the gated entries (edit, re-auth) absent. */
async function loadCapabilities(): Promise<void> {
  try {
    const info = await toolhiveClient.getServerInfo();
    if (destroyed) return;
    serverInfo = info;
  } catch {
    serverInfo = undefined;
  }
}

async function loadOverview(): Promise<void> {
  const mine = ++seq;
  loading = true;
  error = undefined;
  try {
    const [list, st] = await Promise.all([toolhiveClient.getWorkloads(), toolhiveClient.getWorkloadStatus(name)]);
    if (destroyed || mine !== seq) return;
    workload = (list ?? []).find(w => w.name === name);
    status = st?.status ?? workload?.status;
    loading = false;
    void loadUpstream(mine);
  } catch (e) {
    if (destroyed || mine !== seq) return;
    error = asBanner(e);
    loading = false;
  }
}

/**
 * The upstream remote URL is detail-only data (spike D1): the list payload carries just the
 * local proxy `url`, so for remotes it is fetched from the run-config echo on demand. A
 * failure degrades only the Upstream row — never the page.
 */
async function loadUpstream(mine: number): Promise<void> {
  if (workload?.remote !== true) return;
  try {
    const config = await toolhiveClient.getWorkloadConfig(name);
    if (destroyed || mine !== seq) return;
    upstream =
      typeof config?.url === 'string' && config.url.trim() !== ''
        ? { state: 'ready', url: config.url }
        : { state: 'unavailable' };
  } catch {
    if (destroyed || mine !== seq) return;
    upstream = { state: 'unavailable' };
  }
}

async function loadLogs(which: LogKind): Promise<void> {
  const mine = ++logsSeq;
  logsLoading = true;
  logsError = undefined;
  try {
    const payload = which === 'logs' ? await toolhiveClient.getLogs(name) : await toolhiveClient.getProxyLogs(name);
    if (destroyed || mine !== logsSeq) return;
    logs = payload?.logs ?? '';
    logsLoading = false;
  } catch (e) {
    if (destroyed || mine !== logsSeq) return;
    logsError = asBanner(e);
    logsLoading = false;
  }
}

/**
 * The Configuration tab's data: the run-config echo (`getWorkloadConfig`), the same
 * payload the edit dialog round-trips. Fetched on every tab entry like the logs — the
 * echo is cheap and freshness beats a stale definition list.
 */
async function loadConfig(): Promise<void> {
  const mine = ++configSeq;
  configLoading = true;
  configError = undefined;
  try {
    const echo = await toolhiveClient.getWorkloadConfig(name);
    if (destroyed || mine !== configSeq) return;
    config = echo;
    configLoading = false;
  } catch (e) {
    if (destroyed || mine !== configSeq) return;
    configError = asBanner(e);
    configLoading = false;
  }
}

function selectSection(s: Section): void {
  if (s === section) return;
  section = s;
  if (s === 'logs') {
    logs = '';
    void loadLogs(logKind);
  } else if (s === 'configuration') {
    config = undefined;
    void loadConfig();
  }
}

function selectLogKind(k: LogKind): void {
  if (k === logKind) return;
  logKind = k;
  logs = '';
  void loadLogs(k);
}

/** Recovery-callout hook: jump straight to the requested log payload. */
function viewLogs(kind: LogKind): void {
  if (logKind !== kind) {
    logKind = kind;
    logs = '';
  }
  section = 'logs';
  void loadLogs(kind);
}

function refresh(): void {
  void loadOverview();
  if (section === 'logs') void loadLogs(logKind);
  if (section === 'configuration') void loadConfig();
}

// --- Logs toolbar copy affordance (same fallback pattern as DetailOverview's Copy-URL) ----
function flashLogsCopied(): void {
  copiedLogs = true;
  copyLogsFailed = false;
  if (copiedLogsTimer) clearTimeout(copiedLogsTimer);
  copiedLogsTimer = setTimeout(() => (copiedLogs = false), 2000);
}

/**
 * Copy the FILTERED lines — exactly what the viewer displays (`filterLogLines` is the
 * single source for both). `navigator.clipboard` first, then the legacy select-and-copy
 * fallback (`execCommand`); when even that fails the honest hint appears instead of a
 * false "Copied", pointing at the selectable log region for a manual Ctrl/Cmd+C.
 */
async function copyFilteredLogs(): Promise<void> {
  if (filteredLogs.text === '') return;
  try {
    await navigator.clipboard.writeText(filteredLogs.text);
    flashLogsCopied();
    return;
  } catch {
    // fall through to the select-and-copy fallback
  }
  const textarea = document.createElement('textarea');
  textarea.value = filteredLogs.text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  let ok: boolean;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  textarea.remove();
  if (ok) flashLogsCopied();
  else copyLogsFailed = true;
}

/** The breadcrumb link and the Page close button both return to the table. */
function backToList(): void {
  router.goto('/');
}

/**
 * The library Page binds its global Escape key and its always-rendered close
 * button here (native DetailsPage shell). While a modal dialog is open, the
 * dialog owns Escape — it closes itself and restores focus — so the page must
 * not navigate away underneath it; Escape with no dialog returns to the table,
 * like the close button and the breadcrumb.
 *
 * FR-A review: the guard must be STATE-based, not DOM-based. A DOM query runs
 * after the custom dialog's own Escape handler has already unmounted it
 * synchronously, so one key press closed the dialog AND navigated to the
 * table. The editing/reauthOpen state flags are true until the dialogs fully
 * close, making them the reliable guard.
 */
function closeDetail(): void {
  if (editing || reauthOpen) return;
  router.goto('/');
}

/**
 * Move focus to the page heading when the route mounts (a11y baseline: focus
 * follows route changes). Page owns the h1 element, so this wrapper-level
 * attachment focuses the heading inside instead of attaching to it directly.
 */
function focusPageHeading(node: HTMLElement): void {
  const heading = node.querySelector('h1');
  if (heading instanceof HTMLElement) {
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}

onMount(() => {
  // Deep link (PB): the row menu's "View logs" lands on `#/workloads/:name?section=logs`,
  // which opens the Logs section directly. Read the section once at mount — plain
  // navigation keeps the Overview default, and later route changes never move the
  // section the user picked. Same one-shot tinro pattern as App.svelte's legacy /run.
  const stop = router.subscribe(route => {
    if (queryParam(route.query.section) === 'logs') viewLogs(logKind);
  });
  stop();
  void loadOverview();
  void loadCapabilities();
});
onDestroy(() => {
  destroyed = true;
  if (copiedLogsTimer) clearTimeout(copiedLogsTimer);
});
</script>

<div class="detail-page" {@attach focusPageHeading}>
  <DetailsPage title={name} breadcrumbLeftPart="MCP Servers" onbreadcrumbClick={backToList} onclose={closeDetail}>
    {#snippet iconSnippet()}
      <!-- D06: the native detail-header status tile (StatusIcon geometry at the
           native detail size — a 24px glyph in the tile), exact-status driven. -->
      <StatusTile status={displayStatus} size={24} data-testid="detail-server-icon" />
    {/snippet}
    {#snippet actionsSnippet()}
      <div class="actions">
        {#if editAction}
          <button type="button" class="thv-button" data-testid="edit-configuration" onclick={editAction}
            >Edit configuration</button>
        {/if}
        <Button type="secondary" aria-label="Refresh" disabled={loading} onclick={refresh}>Refresh</Button>
      </div>
    {/snippet}
    {#snippet subtitleSnippet()}
      {#if workload}
        <div class="meta-line" data-testid="detail-meta-line">
          <span>{workloadType(workload)}</span>
          <span aria-hidden="true">·</span>
          <span class={statusTone(displayStatus)} data-testid="detail-status">{formatStatus(displayStatus)}</span>
          <span aria-hidden="true">·</span>
          <span>Group: {workload.group ?? '—'}</span>
        </div>
      {/if}
    {/snippet}
    {#snippet tabsSnippet()}
      <div class="filters" role="group" aria-label="Server detail sections">
        <button
          type="button"
          class="tab"
          data-testid="detail-tab-overview"
          aria-pressed={section === 'overview'}
          onclick={() => selectSection('overview')}>Overview</button>
        <button
          type="button"
          class="tab"
          data-testid="detail-tab-tools"
          aria-pressed={section === 'tools'}
          onclick={() => selectSection('tools')}>Tools</button>
        <button
          type="button"
          class="tab"
          data-testid="detail-tab-configuration"
          aria-pressed={section === 'configuration'}
          onclick={() => selectSection('configuration')}>Configuration</button>
        <button
          type="button"
          class="tab"
          data-testid="detail-tab-logs"
          aria-pressed={section === 'logs'}
          onclick={() => selectSection('logs')}>Logs</button>
      </div>
    {/snippet}
    {#snippet contentSnippet()}
      <div class="detail-content">
        {#if section === 'overview'}
          {#if error}
            <ErrorBanner error={error} onRetry={loadOverview} pending={loading} />
          {:else if loading && !workload}
            <div role="status" class="flex items-center gap-2">
              <Spinner size="1em" label="Loading MCP server" />Loading MCP server…
            </div>
          {:else if workload}
            <DetailOverview
              workload={workload}
              status={displayStatus}
              upstream={upstream}
              onViewLogs={viewLogs}
              onReviewAuthentication={reauthAction}
              onReviewConfiguration={editAction} />
          {:else}
            <div class="callout" role="status">{name} is not reported by ToolHive.</div>
          {/if}
        {:else if section === 'tools'}
          {#if error}
            <ErrorBanner error={error} onRetry={loadOverview} pending={loading} />
          {:else if loading && !workload}
            <div role="status" class="flex items-center gap-2">
              <Spinner size="1em" label="Loading MCP server" />Loading MCP server…
            </div>
          {:else if workload}
            <DetailTools tools={workload.tools} />
          {:else}
            <div class="callout" role="status">{name} is not reported by ToolHive.</div>
          {/if}
        {:else if section === 'configuration'}
          {#if configError}
            <ErrorBanner error={configError} onRetry={loadConfig} pending={configLoading} />
          {:else if config}
            <DetailConfiguration config={config} onEdit={editAction} />
          {:else}
            <div role="status" class="flex items-center gap-2">
              <Spinner size="1em" label="Loading configuration" />Loading configuration…
            </div>
          {/if}
        {:else}
          <div class="toolbar">
            <div class="log-search">
              <input
                type="search"
                aria-label="Search logs"
                placeholder="Search logs…"
                data-testid="log-search"
                bind:value={logSearch} />
              {#if logsFiltering}
                <span role="status" data-testid="log-match-count"
                  >{filteredLogs.matchCount} of {filteredLogs.lineCount} lines match</span>
              {/if}
            </div>
            <div class="toolbar-actions">
              <div class="log-toggle" role="group" aria-label="Log type">
                <button
                  type="button"
                  data-testid="log-kind-logs"
                  aria-pressed={logKind === 'logs'}
                  onclick={() => selectLogKind('logs')}>MCP logs</button>
                <button
                  type="button"
                  data-testid="log-kind-proxy"
                  aria-pressed={logKind === 'proxy'}
                  onclick={() => selectLogKind('proxy')}>Proxy logs</button>
              </div>
              <Button type="secondary" class="shrink-0" aria-label="Copy filtered logs" onclick={copyFilteredLogs}
                >Copy filtered logs</Button>
              <Button type="secondary" class="shrink-0" aria-label="Refresh logs" onclick={() => loadLogs(logKind)}
                >Refresh</Button>
              {#if copiedLogs}
                <span role="status" class="copy-note" data-testid="copy-logs-copied">Copied</span>
              {/if}
              {#if copyLogsFailed}
                <span role="status" class="copy-note muted" data-testid="copy-logs-hint"
                  >Copy failed — select the log lines and press Ctrl/Cmd+C.</span>
              {/if}
            </div>
          </div>
          {#if logsError}
            <ErrorBanner error={logsError} onRetry={() => loadLogs(logKind)} pending={logsLoading} />
          {:else if logsLoading && logs === ''}
            <div role="status" class="flex items-center gap-2">
              <Spinner size="1em" label="Loading logs" />Loading logs…
            </div>
          {:else}
            <LogViewer logs={filteredLogs.text} filtering={logsFiltering} query={logSearch} />
          {/if}
        {/if}
      </div>
    {/snippet}
  </DetailsPage>

  {#if editing}
    <EditConfigurationDialog name={name} status={displayStatus} onClose={closeEdit} onSubmitted={editSubmitted} />
  {/if}

  {#if reauthOpen}
    <ReauthDialog
      name={name}
      statusContext={workload?.status_context}
      onClose={closeReauth}
      onAccepted={reauthAccepted} />
  {/if}
</div>
