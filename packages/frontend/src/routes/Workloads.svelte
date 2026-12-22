<script lang="ts">
import { focusHeading } from '../lib/focusHeading';
import { onDestroy, onMount } from 'svelte';
import { router } from 'tinro';
import type { ServerInfo, Workload } from '/@shared/src/types';
import { ToolHiveDeleteTimeoutError } from '/@shared/src/types';
import { toolhiveClient } from '../api/client';
import StatusBadge from '../lib/StatusBadge.svelte';
import ErrorBanner from '../lib/ErrorBanner.svelte';
import { dismissVersionWarning, isVersionWarningDismissed } from '../lib/session';

let { onAddServer = () => undefined }: { onAddServer?: (prefill?: { image?: string; name?: string }) => void } =
  $props();

const POLL_MS = 2000;
const DELETE_POLL_MS = 2000;
const DELETE_MAX_MS = 30_000;
const RECOVER_POLL_MS = 1000;
const RECOVER_MAX_MS = 60_000;
const RECOVER_MAX_CONSECUTIVE_RPC_FAILURES = 3;
const ACTION_ERROR_TTL_MS = 10_000;

interface RowState {
  confirming?: boolean;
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
}

const isNotFound = (e: unknown): boolean =>
  errName(e) === 'ToolHiveApiError' && (e as { status?: number }).status === 404;

async function confirmDelete(name: string) {
  patchRow(name, { confirming: false, deleting: true, error: undefined });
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
const isActiveStatus = (s: string) => s === 'running' || s === 'starting';
const noServer = $derived(serverInfo?.mode === 'none');
const serverStarting = $derived(noServer && Boolean(serverInfo?.starting));
const failedCreates = $derived((serverInfo?.creates ?? []).filter(c => c.state === 'failed'));
const pendingCreates = $derived(
  (serverInfo?.creates ?? []).filter(c => c.state === 'creating' && !workloads.some(w => w.name === c.name)),
);

async function dismissCreate(name: string) {
  if (serverInfo?.creates) serverInfo = { ...serverInfo, creates: serverInfo.creates.filter(c => c.name !== name) };
  await toolhiveClient.dismissCreate(name).catch(() => undefined);
}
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

  <div class="flex items-center justify-between gap-3">
    <h1 class="text-2xl font-semibold outline-none" use:focusHeading>MCP Servers</h1>
    <button type="button" class="thv-button" disabled={noServer || recovering} onclick={() => onAddServer()}
      >Enter image manually</button>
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
    <div class="thv-table-frame">
      <table class="thv-table" aria-busy="true">
        <thead
          ><tr><th>MCP Server</th><th>Status</th><th>Image</th><th>URL</th><th>Group</th><th>Actions</th></tr></thead>
        <tbody><tr><td colspan="6"><div role="status">Loading MCP servers…</div></td></tr></tbody>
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
    <div class="thv-table-frame">
      <table class="thv-table">
        <thead>
          <tr><th>MCP Server</th><th>Status</th><th>Image</th><th>URL</th><th>Group</th><th>Actions</th></tr>
        </thead>
        <tbody>
          {#each workloads as w (w.name)}
            {@const row = rows[w.name] ?? {}}
            <tr data-testid="workload-row" data-name={w.name}>
              <td>
                <a href="/workloads/{w.name}" onclick={e => go(e, `/workloads/${w.name}`)}>{w.name}</a>
              </td>
              <td>
                {#if row.deleting}
                  <StatusBadge status="starting" /> <span class="text-sm">Deleting…</span>
                {:else}
                  <StatusBadge status={w.status} />
                {/if}
              </td>
              <td>{w.package ?? ''}</td>
              <td>{w.url ?? ''}</td>
              <td>{w.group ?? ''}</td>
              <td>
                <div class="flex flex-col gap-2">
                  {#if row.confirming}
                    <div role="group" aria-label="Delete {w.name} confirmation" class="flex gap-2">
                      <button
                        type="button"
                        class="thv-button thv-button-danger"
                        aria-label="Confirm delete {w.name}"
                        onclick={() => confirmDelete(w.name)}>Delete</button>
                      <button
                        type="button"
                        class="thv-button"
                        aria-label="Cancel delete {w.name}"
                        onclick={() => patchRow(w.name, { confirming: false })}>Cancel</button>
                    </div>
                  {:else}
                    <div class="flex gap-2">
                      {#if isActiveStatus(w.status)}
                        <button
                          type="button"
                          class="thv-button"
                          aria-label="Stop {w.name}"
                          disabled={locked(row)}
                          onclick={() => runAction(w.name, () => toolhiveClient.stopWorkload(w.name))}>Stop</button>
                      {:else}
                        <button
                          type="button"
                          class="thv-button"
                          aria-label="Start {w.name}"
                          disabled={locked(row)}
                          onclick={() => runAction(w.name, () => toolhiveClient.startWorkload(w.name))}>Start</button>
                      {/if}
                      <button
                        type="button"
                        class="thv-button thv-button-danger"
                        aria-label="Delete {w.name}"
                        disabled={locked(row)}
                        onclick={() => patchRow(w.name, { confirming: true, error: undefined })}>Delete</button>
                    </div>
                  {/if}
                  {#if row.error}
                    <div role="alert" class="thv-error-text text-sm" data-testid="row-error">
                      {row.error}
                      <button
                        type="button"
                        aria-label="Dismiss error for {w.name}"
                        onclick={() => patchRow(w.name, { error: undefined })}>×</button>
                    </div>
                  {/if}
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</div>
