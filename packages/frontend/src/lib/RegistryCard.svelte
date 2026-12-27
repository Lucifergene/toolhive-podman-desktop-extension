<script lang="ts">
import type { RegistryServer } from '/@shared/src/types';

/**
 * One registry catalog entry card (locked mockup: .registry-card). Used as-is in the
 * three-column grid and the single-column list view. Renders only fields the real
 * registry payload carries; the mockup's illustrative source/version badges are omitted.
 */
let {
  server,
  onConfigure,
  onDetails,
}: {
  server: RegistryServer;
  onConfigure: (server: RegistryServer) => void;
  onDetails: (server: RegistryServer) => void;
} = $props();

const isRemote = $derived(server.url !== undefined);
const title = $derived(server.title ?? server.name);
</script>

<article class="registry-card" data-testid="registry-card" data-name={server.name}>
  <div class="registry-card-main">
    <span class="registry-symbol" aria-hidden="true">{isRemote ? '◌' : '▣'}</span>
    <div class="min-w-0">
      <h2>{title}</h2>
      {#if server.description}<p class="registry-description">{server.description}</p>{/if}
    </div>
    <button
      type="button"
      class="registry-icon-button"
      aria-label={`Configure ${title}`}
      title={`Configure ${title}`}
      onclick={() => onConfigure(server)}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d="M10 3v10m-4-4 4 4 4-4M4 15v2h12v-2"></path>
      </svg>
    </button>
  </div>
  <div class="registry-card-foot">
    <span class="flex flex-wrap items-center gap-1.5">
      <span class="registry-badge" data-testid="registry-kind-badge">{isRemote ? 'Remote' : 'Local'}</span>
      {#if server.status === 'Deprecated'}
        <span class="registry-badge registry-badge-deprecated" data-testid="registry-status-badge">Deprecated</span>
      {/if}
    </span>
    <button type="button" class="thv-link" onclick={() => onDetails(server)}>More details →</button>
  </div>
</article>
