<script lang="ts">
import { focusHeading } from '../lib/focusHeading';
import { onDestroy, onMount } from 'svelte';
import { toolhiveClient } from '../api/client';
import ErrorBanner from '../lib/ErrorBanner.svelte';
import type { RegistryServer } from '/@shared/src/types';

const DEBOUNCE_MS = 300;

let { onAddServer = () => undefined }: { onAddServer?: (prefill?: { image?: string; name?: string }) => void } =
  $props();

let servers = $state<RegistryServer[]>([]);
let query = $state('');
let loading = $state(true);
let error = $state<{ name?: string; message: string }>();
let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;

/** `io.github.stacklok/time` -> `time`; keeps only workload-name-safe characters. */
export function workloadName(name: string): string {
  const last = name.split('/').pop() ?? name;
  const safe = last.toLowerCase().replaceAll(/[^a-z0-9_-]/g, '-');
  let start = 0;
  let end = safe.length;
  while (start < end && safe[start] === '-') start++;
  while (end > start && safe[end - 1] === '-') end--;
  return safe.slice(start, end) || 'server';
}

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

function onInput(): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    load(query.trim()).catch(() => {});
  }, DEBOUNCE_MS);
}

function run(s: RegistryServer): void {
  if (!s.image) return;
  onAddServer({ image: s.image, name: workloadName(s.name) });
}

onMount(() => {
  load('');
});
onDestroy(() => clearTimeout(timer));
</script>

<div class="flex flex-col gap-3 p-4">
  <div class="flex items-center justify-between gap-3">
    <h1 class="text-xl font-semibold outline-none" use:focusHeading>Registry</h1>
    <button type="button" class="rounded border border-[var(--pd-border)] px-3 py-2" onclick={() => onAddServer()}
      >Enter image manually</button>
  </div>
  <input
    type="search"
    class="rounded border px-2 py-1 text-black"
    placeholder="Search registry"
    aria-label="Search registry"
    bind:value={query}
    oninput={onInput} />
  {#if error}
    <ErrorBanner error={error} onRetry={() => load(query.trim())} pending={loading} />
  {:else if loading && servers.length === 0}
    <div>Loading…</div>
  {:else if servers.length === 0}
    <div>{query.trim() ? `No matches for "${query.trim()}"` : 'The registry is empty.'}</div>
  {:else}
    <ul class="flex flex-col gap-2">
      {#each servers as s (s.name)}
        <li class="flex items-center gap-3 rounded border p-3">
          <div class="flex-1">
            <div class="font-semibold">{s.title ?? s.name}</div>
            {#if s.description}<div class="text-sm opacity-80">{s.description}</div>{/if}
            {#if s.image}<div class="font-mono text-xs opacity-60">{s.image}</div>{/if}
          </div>
          <button
            type="button"
            class="rounded bg-purple-500 px-3 py-1 text-white"
            disabled={!s.image}
            aria-label={`Run ${s.title ?? s.name}`}
            onclick={() => run(s)}>Run</button>
        </li>
      {/each}
    </ul>
  {/if}
</div>
