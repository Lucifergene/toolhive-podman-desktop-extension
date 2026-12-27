<script lang="ts">
import { onDestroy, onMount } from 'svelte';
import { router } from 'tinro';
import { focusHeading } from '../lib/focusHeading';
import { toolhiveClient } from '../api/client';
import ErrorBanner from '../lib/ErrorBanner.svelte';
import RegistryCard from '../lib/RegistryCard.svelte';
import RegistryFilterBar, { type RegistryTypeFilter, type RegistryView } from '../lib/RegistryFilterBar.svelte';
import RegistryDetailsDialog from '../lib/RegistryDetailsDialog.svelte';
import RegistryConfigureDialog from '../lib/RegistryConfigureDialog.svelte';
import type { RegistryServer } from '/@shared/src/types';

const DEBOUNCE_MS = 300;

let { onAddServer = () => undefined }: { onAddServer?: (prefill?: { image?: string; name?: string }) => void } =
  $props();

let servers = $state<RegistryServer[]>([]);
let query = $state('');
let typeFilter = $state<RegistryTypeFilter>('all');
let view = $state<RegistryView>('grid');
let loading = $state(true);
let refreshing = $state(false);
let error = $state<{ name?: string; message: string }>();
let dialog = $state<{ mode: 'details' | 'configure'; server: RegistryServer }>();
let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;

/** Remote entries are URL-backed (`remote_servers`); everything else is image-backed (`servers`). */
const isRemote = (server: RegistryServer): boolean => server.url !== undefined;
const visible = $derived(
  servers.filter(server => typeFilter === 'all' || (typeFilter === 'remote') === isRemote(server)),
);
const filtering = $derived(Boolean(query.trim()) || typeFilter !== 'all');

async function load(q: string): Promise<void> {
  const mine = ++seq;
  loading = true;
  try {
    const result = q ? await toolhiveClient.searchRegistry(q) : await toolhiveClient.listRegistry();
    if (mine !== seq) return;
    servers = result;
    error = undefined;
  } catch (err) {
    if (mine !== seq) return;
    error = err instanceof Error ? err : { message: String(err) };
  } finally {
    if (mine === seq) loading = false;
  }
}

async function refresh(): Promise<void> {
  if (refreshing) return;
  clearTimeout(timer);
  timer = undefined;
  const mine = ++seq;
  const activeQuery = query.trim();
  refreshing = true;
  loading = false;
  error = undefined;
  try {
    await toolhiveClient.refreshRegistry();
    const all = await toolhiveClient.listRegistry();
    const results = activeQuery ? await toolhiveClient.searchRegistry(activeQuery) : all;
    if (mine !== seq || activeQuery !== query.trim()) return;
    servers = results;
  } catch (err) {
    if (mine === seq) error = err instanceof Error ? err : { message: String(err) };
  } finally {
    refreshing = false;
  }
}

function handleSearchInput(next: string): void {
  query = next;
  clearTimeout(timer);
  timer = setTimeout(() => {
    load(query.trim()).catch(() => undefined);
  }, DEBOUNCE_MS);
}

function openConfigure(server: RegistryServer): void {
  dialog = { mode: 'configure', server };
}

function openDetails(server: RegistryServer): void {
  dialog = { mode: 'details', server };
}

function closeDialog(): void {
  dialog = undefined;
}

/** Install kick-off accepted: follow the create pipeline's progress on MCP Servers. */
function handleInstalled(): void {
  dialog = undefined;
  router.goto('/');
}

function goSettings(): void {
  router.goto('/settings');
}

onMount(() => {
  load('');
});
onDestroy(() => clearTimeout(timer));
</script>

<div class="thv-page">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <h1 class="text-2xl font-semibold outline-none" {@attach focusHeading}>Registry</h1>
    <div class="flex flex-wrap items-center gap-2">
      <button type="button" class="thv-button" onclick={goSettings}>Configure source</button>
      <button type="button" class="thv-button thv-button-primary" onclick={() => onAddServer()}
        >Add custom server</button>
    </div>
  </div>

  <RegistryFilterBar
    query={query}
    bind:typeFilter={typeFilter}
    bind:view={view}
    disabled={refreshing}
    onSearchInput={handleSearchInput} />

  {#if error}
    <ErrorBanner error={error} onRetry={() => load(query.trim())} pending={loading} />
  {/if}

  <div class="flex flex-wrap items-center justify-between gap-3">
    <strong class="registry-count" aria-live="polite"
      >{visible.length}
      {visible.length === 1 ? 'entry' : 'entries'}
      in catalog</strong>
    <button
      type="button"
      class="thv-link"
      disabled={refreshing}
      aria-label="Refresh catalog"
      aria-busy={refreshing}
      onclick={() => refresh()}>{refreshing ? 'Refreshing…' : 'Refresh catalog'}</button>
  </div>

  {#if loading && servers.length === 0}
    <div role="status">Loading…</div>
  {:else if visible.length === 0}
    <div class="registry-callout registry-empty" role="status" data-testid="registry-empty">
      {#if filtering}
        No catalog entries match your search and type filter.
      {:else}
        No catalog entries in the ToolHive registry.
      {/if}
    </div>
  {:else}
    <div class={view === 'grid' ? 'registry-grid' : 'registry-list'} data-testid="registry-results">
      {#each visible as server (server.name)}
        <RegistryCard server={server} onConfigure={openConfigure} onDetails={openDetails} />
      {/each}
    </div>
  {/if}

  <div class="registry-callout">
    Catalog metadata comes from the configured ToolHive registry. No publisher, version, installed, or featured badges
    are inferred.
  </div>
</div>

{#if dialog}
  {#if dialog.mode === 'details'}
    <RegistryDetailsDialog server={dialog.server} onClose={closeDialog} onConfigure={openConfigure} />
  {:else}
    <RegistryConfigureDialog server={dialog.server} onClose={closeDialog} onInstalled={handleInstalled} />
  {/if}
{/if}
