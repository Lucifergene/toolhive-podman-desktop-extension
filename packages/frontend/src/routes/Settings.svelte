<script lang="ts">
import { focusHeading } from '../lib/focusHeading';
import ErrorBanner from '../lib/ErrorBanner.svelte';
import { Button, LinearProgress } from '@podman-desktop/ui-svelte';
import { onMount } from 'svelte';
import type { ServerInfo } from '/@shared/src/types';
import { toolhiveClient } from '../api/client';

const MODE_CLASSES: Record<string, string> = {
  discovered: 'status-running',
  spawned: 'status-spawned',
  none: 'status-grey',
};

const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** Shape the raw rejection for the shared ErrorBanner (same helper as WorkloadDetail). */
const asBanner = (e: unknown): { name?: string; message: string } =>
  e && typeof e === 'object' && 'message' in e ? (e as Error) : { message: errMsg(e) };

let info = $state<ServerInfo | undefined>();
let connectOnly = $state(false);
let error = $state<{ name?: string; message: string } | undefined>();

const POLL_MS = 1000;
const FOLLOW_MAX_MS = 60_000;
const FOLLOW_MAX_CONSECUTIVE_RPC_FAILURES = 3;

onMount(() => {
  toolhiveClient
    .getConfiguration('toolhive')
    .then(cfg => {
      connectOnly = !!cfg?.connectOnly;
    })
    .catch(e => {
      error = asBanner(e);
    });
  toolhiveClient
    .getServerInfo()
    .then(i => {
      info = i;
      // Mounted mid-spawn (e.g. during activation): follow the attempt to its outcome.
      if (i.starting) follow().catch(e => (error = asBanner(e)));
    })
    .catch(e => {
      error = asBanner(e);
    });
  return () => {
    destroyed = true;
  };
});

let destroyed = false;
let starting = $state(false);
let installing = $state(false);

async function download(): Promise<void> {
  installing = true;
  try {
    await toolhiveClient.installThv();
    while (!destroyed) {
      await new Promise(r => setTimeout(r, POLL_MS));
      if (destroyed) break;
      info = await toolhiveClient.getServerInfo();
      if (info.installState !== 'downloading' && info.installState !== 'verifying') break;
    }
  } catch (e) {
    error = asBanner(e);
  } finally {
    installing = false;
  }
}

async function onToggle(event: Event): Promise<void> {
  const next = (event.currentTarget as HTMLInputElement).checked;
  const prev = connectOnly;
  connectOnly = next;
  try {
    await toolhiveClient.updateConfiguration('toolhive', { connectOnly: next });
    error = undefined;
  } catch (e) {
    connectOnly = prev;
    error = asBanner(e);
  }
}

/** Polls getServerInfo until the in-flight attempt resolves (server up, or failed with lastError). */
async function follow(): Promise<void> {
  starting = true;
  const deadline = Date.now() + FOLLOW_MAX_MS;
  let consecutiveRpcFailures = 0;
  try {
    while (!destroyed && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, POLL_MS));
      if (destroyed) break;
      try {
        info = await toolhiveClient.getServerInfo();
        consecutiveRpcFailures = 0;
      } catch (e) {
        consecutiveRpcFailures++;
        if (consecutiveRpcFailures >= FOLLOW_MAX_CONSECUTIVE_RPC_FAILURES) throw e;
        continue;
      }
      if (info.mode !== 'none' || !info.starting) break;
    }
    if (!destroyed && Date.now() >= deadline && info?.starting) {
      info = { ...info, starting: undefined };
      throw new Error('Could not confirm ToolHive server startup within 60 seconds.');
    }
  } catch (e) {
    if (info?.starting) info = { ...info, starting: undefined };
    throw e;
  } finally {
    starting = false;
  }
}

async function start(): Promise<void> {
  try {
    await toolhiveClient.startServer();
    await follow();
  } catch (e) {
    error = asBanner(e);
  }
}
</script>

<div class="thv-page">
  <h1 class="text-xl font-semibold outline-none" use:focusHeading>Settings</h1>
  <!-- Shared ErrorBanner (PB): one error surface across Workloads/Registry/Detail/Settings.
       Settings has no dedicated retry action (Start server / Download thv already re-run
       the failed operation), so the banner renders without onRetry per its props. -->
  {#if error}<ErrorBanner error={error} />{/if}
  {#if info}
    <div class="thv-card p-4">
      <dl class="grid grid-cols-[10rem_1fr] gap-x-4 gap-y-3">
        <dt class="text-[var(--thv-muted)]">Server mode</dt>
        <dd>
          <span
            data-testid="mode-badge"
            data-variant={info.mode}
            class="inline-block rounded px-2 py-0.5 text-xs font-semibold {MODE_CLASSES[info.mode] ??
              MODE_CLASSES.none}">{info.mode}</span>
        </dd>
        {#if info.socketPath}
          <dt class="text-[var(--thv-muted)]">Socket path</dt>
          <dd>{info.socketPath}</dd>
        {/if}
        {#if info.thvVersion}
          <dt class="text-[var(--thv-muted)]">thv version</dt>
          <dd>
            <span>{info.thvVersion}</span>
            {#if info.versionBelowFloor}<span class="thv-warning-text ml-2">⚠ below v0.79.0</span>{/if}
          </dd>
        {/if}
      </dl>
    </div>
    {#if info.installState}
      <div data-testid="install-state">
        {#if info.installState === 'downloading'}Downloading thv…{/if}
        {#if info.installState === 'verifying'}Verifying thv…{/if}
        {#if info.installState === 'downloading' || info.installState === 'verifying'}
          <div class="mt-1 max-w-sm"><LinearProgress /></div>
        {/if}
        {#if info.installState === 'done'}thv installed.{/if}
        {#if info.installState === 'failed'}<span role="alert" class="thv-error-text"
            >Install failed: {info.installError}</span
          >{/if}
      </div>
    {/if}
    {#if info.noBinary && info.installState !== 'done'}
      <Button type="primary" onclick={download} disabled={installing}>Download thv…</Button>
    {/if}
    {#if info.mode === 'none' && info.starting && !starting}
      <div role="status" data-testid="server-starting">Starting ToolHive server…</div>
    {:else if info.mode === 'none'}
      {#if info.lastError && !starting}
        {#if info.reason === 'runtime-unavailable'}
          <div role="alert" data-testid="last-error" class="thv-card thv-alert-error p-3">
            <div class="font-semibold">ToolHive can't reach a container runtime</div>
            <ol class="list-decimal pl-5 text-sm">
              <li>Open Podman Desktop's Resources tab and confirm the Podman machine shows "Running".</li>
              <li>
                If you just started Podman Desktop or restarted the machine, wait a few seconds — it can take a moment
                to become reachable.
              </li>
              <li>Click Start server below to retry.</li>
            </ol>
            <div class="mt-2 text-xs text-[var(--thv-muted)]">{info.lastError}</div>
          </div>
        {:else}
          <div role="alert" data-testid="last-error" class="thv-error-text">
            Server failed to start{info.reason ? ` (${info.reason})` : ''}: {info.lastError}
          </div>
        {/if}
      {/if}
      <Button type="primary" onclick={start} disabled={starting}>{starting ? 'Starting…' : 'Start server'}</Button>
    {/if}
  {/if}
  <div class="thv-card flex flex-col gap-3 p-4">
    <label class="flex items-center gap-2">
      <input type="checkbox" checked={connectOnly} onchange={onToggle} />
      <span>Connect only (never spawn thv)</span>
    </label>
    <p class="text-sm text-[var(--thv-muted)]">
      Takes effect after reloading the extension / restarting Podman Desktop
    </p>
  </div>
  <!-- F1-07: the community/not-endorsed statement, exactly as the mockup's Diagnostics
       section shows it. Understated — a plain metadata row, no banner. -->
  <section data-testid="diagnostics">
    <h2 class="text-lg font-semibold">Diagnostics</h2>
    <div class="thv-card p-4">
      <dl class="grid grid-cols-[10rem_1fr] gap-x-4 gap-y-3">
        <dt class="text-[var(--thv-muted)]">About</dt>
        <dd data-testid="community-statement">
          Community extension; not affiliated with or endorsed by Stacklok. ToolHive is a trademark of Stacklok.
        </dd>
      </dl>
    </div>
  </section>
</div>
