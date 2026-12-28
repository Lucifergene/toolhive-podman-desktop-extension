<script lang="ts">
import { onDestroy } from 'svelte';
import { Button } from '@podman-desktop/ui-svelte';
import { dialogFocus } from './dialogFocus';
import { focusHeading } from './focusHeading';
import type { RegistryServer } from '/@shared/src/types';

/**
 * More-details dialog for one registry entry (locked mockup: registryDetail modal).
 * Shows only fields the real registry payload carries (spike
 * docs/research/2026-12-27-thv-registry-collections-spike.md): description, tier, status,
 * transport, tags, metadata{stars,last_updated}, overview, repository and the image/url
 * reference. The mockup's illustrative "Required inputs" and per-entry notes have no
 * payload backing and are omitted.
 */
let {
  server,
  onClose,
  onConfigure,
}: {
  server: RegistryServer;
  onClose: () => void;
  onConfigure: (server: RegistryServer) => void;
} = $props();

const title = $derived(server.title ?? server.name);
const isRemote = $derived(server.url !== undefined);
const reference = $derived(server.image ?? server.url ?? '');

/** Date portion of the RFC 3339 last_updated timestamp; an unparseable value is shown as-is. */
function formatDate(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString().slice(0, 10);
}

let dialogElement: HTMLDivElement;

// Focus restore: the trigger that opened this dialog gets focus back on close (Escape,
// Close and the configure handoff all unmount it in the parent). Captured before the
// {@attach focusHeading} effect moves focus into the dialog.
const focus = dialogFocus();
focus.capture();

onDestroy(() => {
  focus.restore();
});

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault();
    onClose();
    return;
  }
  if (event.key !== 'Tab') return;
  const focusable = [
    ...(dialogElement?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex="0"]',
    ) ?? []),
  ];
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogElement)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}
</script>

<div
  class="fixed inset-0 z-50 flex items-center justify-center bg-[var(--pd-modal-fade,#ffffff)]/60 p-3 sm:p-6"
  role="presentation"
  onclick={event => event.target === event.currentTarget && onClose()}>
  <div
    bind:this={dialogElement}
    role="dialog"
    aria-modal="true"
    aria-labelledby="registry-details-title"
    tabindex="-1"
    class="registry-dialog flex max-h-[min(92vh,900px)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[var(--pd-modal-border,#c8c8c8)] bg-[var(--pd-modal-bg,#f9fafb)] text-[var(--pd-default-text,inherit)]"
    onkeydown={onKeydown}>
    <header
      class="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--pd-content-table-border,#e4e4e4)] p-5">
      <div>
        <h2 id="registry-details-title" class="text-xl font-semibold outline-none" {@attach focusHeading}>{title}</h2>
        <p class="text-sm text-[var(--pd-content-card-text,#535051)]">{server.name}</p>
      </div>
      <button
        type="button"
        class="rounded px-2 py-1 hover:bg-black/10"
        aria-label="Close dialog"
        onclick={() => onClose()}>×</button>
    </header>

    <div class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5">
      {#if server.description}<p class="text-sm">{server.description}</p>{/if}

      <dl class="registry-meta">
        <dt>Type</dt>
        <dd>{isRemote ? 'Remote' : 'Local'}</dd>
        <dt>Reference</dt>
        <dd class="font-mono text-xs">{reference}</dd>
        {#if server.transport}
          <dt>Transport</dt>
          <dd>{server.transport}</dd>
        {/if}
        {#if server.tier}
          <dt>Tier</dt>
          <dd>{server.tier}</dd>
        {/if}
        {#if server.status}
          <dt>Status</dt>
          <dd>{server.status}</dd>
        {/if}
        {#if server.metadata?.stars !== undefined}
          <dt>Stars</dt>
          <dd>★ {server.metadata.stars}</dd>
        {/if}
        {#if server.metadata?.last_updated}
          <dt>Last updated</dt>
          <dd>{formatDate(server.metadata.last_updated)}</dd>
        {/if}
        {#if server.repository}
          <dt>Repository</dt>
          <dd>
            <a class="thv-link" href={server.repository} target="_blank" rel="noopener noreferrer"
              >{server.repository}</a>
          </dd>
        {/if}
      </dl>

      {#if server.tags?.length}
        <div>
          <h3 class="mb-2 text-sm font-semibold">Tags</h3>
          <div class="registry-tags">
            {#each server.tags as tag (tag)}<span class="registry-tag">{tag}</span>{/each}
          </div>
        </div>
      {/if}

      {#if server.overview}
        <div>
          <h3 class="mb-2 text-sm font-semibold">Overview</h3>
          <!-- Preformatted payload text: rendered as-is, never executed. -->
          <pre class="registry-overview text-xs">{server.overview}</pre>
        </div>
      {/if}
    </div>

    <footer class="flex shrink-0 justify-end gap-3 border-t border-[var(--pd-content-table-border,#e4e4e4)] p-4">
      <Button type="secondary" onclick={() => onClose()}>Close</Button>
      <Button type="primary" onclick={() => onConfigure(server)}>Configure installation</Button>
    </footer>
  </div>
</div>
