<script lang="ts">
import { focusHeading } from '../lib/focusHeading';
import { onDestroy, onMount } from 'svelte';
import { router } from 'tinro';
import type { Workload } from '/@shared/src/types';
import { toolhiveClient } from '../api/client';
import StatusBadge from '../lib/StatusBadge.svelte';
import ErrorBanner from '../lib/ErrorBanner.svelte';
import LogViewer from '../lib/LogViewer.svelte';

let { name }: { name: string } = $props();

type Tab = 'logs' | 'proxy';
let tab = $state<Tab>('logs');
let workload = $state<Workload | undefined>();
let status = $state<string | undefined>();
let logs = $state('');
let loading = $state(true);
let error = $state<{ name?: string; message: string } | undefined>();
let actionError = $state<string | undefined>();
let restarting = $state(false);
let copied = $state(false);
let copyFailed = $state(false);
let urlInput: HTMLInputElement | undefined = $state();
let copiedTimer: ReturnType<typeof setTimeout> | undefined;
let destroyed = false;
let seq = 0;

const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const asBanner = (e: unknown): { name?: string; message: string } =>
  e && typeof e === 'object' && 'message' in e ? (e as Error) : { message: errMsg(e) };

async function load(which: Tab = tab) {
  const mine = ++seq;
  loading = true;
  try {
    const [list, st, payload] = await Promise.all([
      toolhiveClient.getWorkloads(),
      toolhiveClient.getWorkloadStatus(name),
      which === 'logs' ? toolhiveClient.getLogs(name) : toolhiveClient.getProxyLogs(name),
    ]);
    if (destroyed || mine !== seq) return;
    workload = (list ?? []).find(w => w.name === name);
    status = st?.status ?? workload?.status;
    logs = payload?.logs ?? '';
    error = undefined;
  } catch (e) {
    if (destroyed || mine !== seq) return;
    error = asBanner(e);
  } finally {
    if (!destroyed && mine === seq) loading = false;
  }
}

onMount(() => void load());
onDestroy(() => {
  destroyed = true;
  if (copiedTimer) clearTimeout(copiedTimer);
});

function selectTab(t: Tab) {
  if (t === tab) return;
  tab = t;
  logs = '';
  void load(t);
}

async function restart() {
  if (restarting) return;
  restarting = true;
  actionError = undefined;
  try {
    await toolhiveClient.restartWorkload(name);
    void load();
  } catch (e) {
    actionError = errMsg(e);
  } finally {
    restarting = false;
  }
}

function flashCopied() {
  copied = true;
  copyFailed = false;
  if (copiedTimer) clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => (copied = false), 2000);
}

async function copyUrl() {
  const url = workload?.url;
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    flashCopied();
    return;
  } catch {
    // fall through to the select-and-copy fallback
  }
  urlInput?.focus();
  urlInput?.select();
  let ok: boolean;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  if (ok) flashCopied();
  else copyFailed = true; // URL stays selected in the input; user can press Ctrl/Cmd+C
}
</script>

<div class="thv-page">
  <a
    class="thv-link w-fit"
    href="/"
    onclick={e => {
      e.preventDefault();
      router.goto('/');
    }}>← Back to MCP Servers</a>
  <h1 class="text-2xl font-semibold outline-none" use:focusHeading>{name}</h1>

  <div class="thv-card flex flex-col gap-3 p-4" data-testid="status-card">
    <div class="flex items-center gap-3">
      {#if status}<StatusBadge status={status} />{/if}
      {#if workload?.package}<span class="text-sm opacity-80">{workload.package}</span>{/if}
      {#if workload?.group}<span class="text-sm opacity-80">group: {workload.group}</span>{/if}
    </div>
    {#if workload?.url}
      <div class="flex items-center gap-2">
        <input
          bind:this={urlInput}
          type="text"
          readonly
          aria-label="Workload URL"
          class="flex-1 rounded border border-[var(--thv-border)] bg-[var(--pd-content-bg)] px-2 py-1 text-sm"
          value={workload.url}
          onfocus={e => e.currentTarget.select()} />
        <button type="button" class="thv-button" aria-label="Copy URL" onclick={copyUrl}>Copy</button>
        {#if copied}<span role="status" class="text-sm text-green-600">Copied</span>{/if}
        {#if copyFailed}<span role="status" class="text-sm">Press Ctrl/Cmd+C to copy the selected URL</span>{/if}
      </div>
    {/if}
    <div class="flex gap-2">
      <button
        type="button"
        aria-label="Restart {name}"
        class="thv-button thv-button-primary"
        disabled={restarting}
        onclick={restart}>{restarting ? 'Restarting…' : 'Restart'}</button>
      <button type="button" class="thv-button" aria-label="Refresh" disabled={loading} onclick={() => load()}
        >Refresh</button>
    </div>
    {#if actionError}<div role="alert" class="thv-error-text text-sm">{actionError}</div>{/if}
  </div>

  <div role="tablist" aria-label="Log type" class="flex gap-2 border-b border-[var(--thv-border)]">
    <button type="button" class="thv-button" role="tab" aria-selected={tab === 'logs'} onclick={() => selectTab('logs')}
      >Logs</button>
    <button
      type="button"
      class="thv-button"
      role="tab"
      aria-selected={tab === 'proxy'}
      onclick={() => selectTab('proxy')}>Proxy logs</button>
  </div>

  <div role="tabpanel">
    {#if error}
      <ErrorBanner error={error} onRetry={() => load()} pending={loading} />
    {:else if loading && logs === ''}
      <div role="status" class="p-3 opacity-70">Loading logs…</div>
    {:else}
      <LogViewer logs={logs} />
    {/if}
  </div>
</div>
