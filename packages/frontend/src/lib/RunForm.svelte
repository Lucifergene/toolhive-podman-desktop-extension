<script lang="ts">
import { focusHeading } from './focusHeading';
import { router } from 'tinro';
import { toolhiveClient } from '../api/client';
import { ToolHiveConnectionError, ToolHiveNoServerError, type CreateWorkloadRequest } from '/@shared/src/types';

let { image = '', name = '' }: { image?: string; name?: string } = $props();

// svelte-ignore state_referenced_locally
let wName = $state(name);
// svelte-ignore state_referenced_locally
let wImage = $state(image);
let group = $state('');
let port = $state('');
let envRows = $state<{ key: string; value: string }[]>([]);
let pending = $state(false);
let fieldError = $state<string>();
let unavailable = $state(false);

const MAX_ERR = 300;
function sanitize(msg: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = msg.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return clean.length > MAX_ERR ? clean.slice(0, MAX_ERR) + '…' : clean;
}

const canSubmit = $derived(wName.trim() !== '' && wImage.trim() !== '' && !pending);

async function submit(e?: Event): Promise<void> {
  e?.preventDefault();
  if (pending || !canSubmit) return;
  const req: CreateWorkloadRequest = { name: wName.trim(), image: wImage.trim() };
  const env: Record<string, string> = {};
  for (const r of envRows) if (r.key.trim()) env[r.key.trim()] = r.value;
  if (Object.keys(env).length) req.env_vars = env;
  if (group.trim()) req.group = group.trim();
  if (port.trim() && Number.isInteger(Number(port))) req.proxy_port = Number(port);
  pending = true;
  fieldError = undefined;
  unavailable = false;
  try {
    await toolhiveClient.createWorkload(req);
    pending = false;
    router.goto('/');
    return;
  } catch (err) {
    pending = false;
    if (err instanceof ToolHiveConnectionError || err instanceof ToolHiveNoServerError) {
      unavailable = true;
    } else {
      fieldError = sanitize(err instanceof Error ? err.message : String(err));
    }
  }
}
</script>

<form class="flex max-w-xl flex-col gap-3 p-4" onsubmit={submit}>
  <h1 class="text-xl font-semibold outline-none" use:focusHeading>Run MCP server</h1>
  <label class="flex flex-col gap-1"
    >Name *
    <input class="rounded border px-2 py-1 text-black" required bind:value={wName} />
  </label>
  <label class="flex flex-col gap-1"
    >Image *
    <input class="rounded border px-2 py-1 text-black" required bind:value={wImage} />
  </label>
  <label class="flex flex-col gap-1"
    >Group
    <input class="rounded border px-2 py-1 text-black" bind:value={group} />
  </label>
  <label class="flex flex-col gap-1"
    >Proxy port
    <input class="rounded border px-2 py-1 text-black" type="number" min="1" max="65535" bind:value={port} />
  </label>
  <fieldset class="flex flex-col gap-2">
    <legend>Environment variables</legend>
    {#each envRows as row, i (i)}
      <div class="flex gap-2">
        <input class="rounded border px-2 py-1 text-black" aria-label={`Env key ${i + 1}`} bind:value={row.key} />
        <input class="rounded border px-2 py-1 text-black" aria-label={`Env value ${i + 1}`} bind:value={row.value} />
        <button type="button" aria-label={`Remove env ${i + 1}`} onclick={() => envRows.splice(i, 1)}>Remove</button>
      </div>
    {/each}
    <button type="button" class="self-start underline" onclick={() => envRows.push({ key: '', value: '' })}
      >Add env var</button>
  </fieldset>

  {#if unavailable}
    <div role="alert" class="flex items-center gap-3 rounded border border-red-600 bg-red-600/10 p-3">
      <span class="flex-1">Server unavailable</span>
      <button
        type="button"
        class="rounded bg-purple-500 px-3 py-1 text-white"
        disabled={pending}
        onclick={() => submit()}>Retry</button>
    </div>
  {/if}
  {#if fieldError}
    <div role="alert" data-testid="field-error" class="rounded border border-red-600 bg-red-600/10 p-3">
      {fieldError}
    </div>
  {/if}

  <button
    type="submit"
    class="self-start rounded bg-purple-500 px-4 py-1 text-white disabled:opacity-50"
    disabled={pending}
    aria-busy={pending}>{pending ? 'Running…' : 'Run'}</button>
</form>
