<script lang="ts">
import { focusHeading } from '../lib/focusHeading';
import { onMount } from 'svelte';
import type { ServerInfo } from '/@shared/src/types';
import { toolhiveClient } from '../api/client';

const MODE_CLASSES: Record<string, string> = {
  discovered: 'bg-green-600 text-white',
  spawned: 'bg-blue-600 text-white',
  none: 'bg-gray-500 text-white',
};

let info = $state<ServerInfo | undefined>();
let connectOnly = $state(false);
let error = $state<string | undefined>();

const POLL_MS = 1000;
const POLL_MAX_MS = 20_000;

onMount(() => {
  toolhiveClient
    .getConfiguration('toolhive')
    .then(cfg => {
      connectOnly = !!cfg?.connectOnly;
    })
    .catch(e => {
      error = e instanceof Error ? e.message : String(e);
    });
  toolhiveClient
    .getServerInfo()
    .then(i => {
      info = i;
      // Mounted mid-spawn (e.g. during activation): follow the attempt to its outcome.
      if (i.starting) follow().catch(e => (error = e instanceof Error ? e.message : String(e)));
    })
    .catch(e => {
      error = e instanceof Error ? e.message : String(e);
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
    error = e instanceof Error ? e.message : String(e);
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
    error = e instanceof Error ? e.message : String(e);
  }
}

/** Polls getServerInfo until the in-flight attempt resolves (server up, or failed with lastError). */
async function follow(): Promise<void> {
  starting = true;
  try {
    const deadline = Date.now() + POLL_MAX_MS;
    while (!destroyed && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, POLL_MS));
      if (destroyed) break;
      info = await toolhiveClient.getServerInfo();
      if (info.mode !== 'none' || !info.starting) break;
    }
  } finally {
    starting = false;
  }
}

async function start(): Promise<void> {
  try {
    await toolhiveClient.startServer();
    await follow();
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
}
</script>

<div class="p-4 space-y-4">
  <h1 class="text-xl font-semibold outline-none" use:focusHeading>Settings</h1>
  {#if error}<div role="alert" class="text-red-500">{error}</div>{/if}
  {#if info}
    <dl class="grid grid-cols-[10rem_1fr] gap-2">
      <dt>Server mode</dt>
      <dd>
        <span
          data-testid="mode-badge"
          data-variant={info.mode}
          class="inline-block rounded px-2 py-0.5 text-xs font-semibold {MODE_CLASSES[info.mode] ?? MODE_CLASSES.none}"
          >{info.mode}</span>
      </dd>
      {#if info.socketPath}
        <dt>Socket path</dt>
        <dd>{info.socketPath}</dd>
      {/if}
      {#if info.thvVersion}
        <dt>thv version</dt>
        <dd>
          <span>{info.thvVersion}</span>
          {#if info.versionBelowFloor}<span class="ml-2 text-amber-500">⚠ below v0.79.0</span>{/if}
        </dd>
      {/if}
    </dl>
    {#if info.installState}
      <div data-testid="install-state">
        {#if info.installState === 'downloading'}Downloading thv…{/if}
        {#if info.installState === 'verifying'}Verifying thv…{/if}
        {#if info.installState === 'done'}thv installed.{/if}
        {#if info.installState === 'failed'}<span role="alert" class="text-red-500"
            >Install failed: {info.installError}</span
          >{/if}
      </div>
    {/if}
    {#if info.noBinary && info.installState !== 'done'}
      <button class="rounded bg-purple-600 px-3 py-1 text-white" onclick={download} disabled={installing}
        >Download thv…</button>
    {/if}
    {#if info.mode === 'none' && info.starting && !starting}
      <div role="status" data-testid="server-starting">Starting ToolHive server…</div>
    {:else if info.mode === 'none'}
      {#if info.lastError && !starting}
        <div role="alert" data-testid="last-error" class="text-red-500">
          Server failed to start{info.reason ? ` (${info.reason})` : ''}: {info.lastError}
        </div>
      {/if}
      <button class="rounded bg-purple-600 px-3 py-1 text-white" onclick={start} disabled={starting}
        >{starting ? 'Starting…' : 'Start server'}</button>
    {/if}
  {/if}
  <div>
    <label class="flex items-center gap-2">
      <input type="checkbox" checked={connectOnly} onchange={onToggle} />
      <span>Connect only (never spawn thv)</span>
    </label>
    <p class="text-sm text-gray-400">Takes effect after reloading the extension / restarting Podman Desktop</p>
  </div>
</div>
