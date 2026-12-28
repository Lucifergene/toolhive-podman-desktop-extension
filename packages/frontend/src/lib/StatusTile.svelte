<style>
/*
   * D06: token-equivalent of the library StatusIcon (ui-svelte 1.31.0,
   * statusIcon/StatusIcon.svelte) geometry. Solid states are a contrast
   * glyph on a filled rounded tile — p-1 around a 20px glyph = 28px;
   * inactive states are a 2px outlined tile — border-2 + p-0.5 around the
   * same glyph = 28px (24px glyph in the detail header = 32px, the native
   * detail size). Colors follow the host status roles; fallbacks are the
   * host's own light-theme values so the standalone webview still renders
   * the hierarchy.
   */
.status-tile {
  display: grid;
  place-content: center;
  flex: none;
  border-radius: 2px; /* rounded-sm */
}

.status-tile-solid {
  padding: 4px; /* p-1 */
  color: var(--pd-status-contrast, #ffffff);
}

.status-tile-outline {
  padding: 2px; /* p-0.5 */
  border: 2px solid var(--pd-status-not-running, #464649);
  color: var(--pd-status-not-running, #464649);
}

.status-tile-running {
  background: var(--pd-status-running, #3c8d47);
}

.status-tile-degraded {
  background: var(--pd-status-degraded, #b45309);
}
</style>

<script lang="ts">
import { Spinner } from '@podman-desktop/ui-svelte';
import { WARNING_STATUSES, isTransitioningStatus } from '/@shared/src/types';
import { formatStatus } from './serverTable';
import McpServerIcon from './McpServerIcon.svelte';

/**
 * D06: the workload status tile shared by the Servers row and the detail
 * header. VISUAL MAPPING ONLY — the exact backend status drives every
 * mapping through the shared taxonomy helpers; statuses, recovery guidance
 * and action eligibility are never remapped here.
 *
 * State roles (mirroring the native StatusIcon families):
 * - `running` → green filled tile, MCP glyph in the contrast color. Green
 *   stays EXACTLY on `running` — the app's long-standing truthfulness
 *   contract (never inferred from transitions).
 * - WARNING_STATUSES (error, unhealthy, unknown, unauthenticated,
 *   policy_stopped) → degraded filled tile — attention states are
 *   distinguishable from stopped, sharing the one display-tone set the
 *   status text already uses.
 * - transitioning (starting, stopping, removing) → neutral outlined tile
 *   with a Spinner, the native StatusIcon treatment for in-flight
 *   operations (DELETING/UPDATING). The native STARTING token is the same
 *   green as RUNNING, so a filled tile would present a transition as
 *   confirmed running — the spinner keeps "in progress" visible without
 *   ever claiming running.
 * - everything else (stopped, auth_retrying, statuses outside the v0.80.0
 *   enum) → neutral outlined tile with the MCP glyph.
 *
 * The MCP glyph and the exact formatted status text stay on their surfaces;
 * the tile only replaces the glyph's bare color treatment.
 */
let {
  status,
  size = 20,
  class: className = '',
  ...rest
}: { status: string; size?: number; class?: string } & Record<string, unknown> = $props();

const running = $derived(status === 'running');
const degraded = $derived(!running && WARNING_STATUSES.has(status));
const transitioning = $derived(!running && !degraded && isTransitioningStatus(status));
const solid = $derived(running || degraded);
const label = $derived(formatStatus(status));
</script>

<div
  class="status-tile {solid ? 'status-tile-solid' : 'status-tile-outline'}
    {running ? 'status-tile-running' : ''}{degraded ? 'status-tile-degraded' : ''} {className}"
  title={label}
  {...rest}>
  {#if transitioning}
    <Spinner size="1.4em" label={label} />
  {:else}
    <McpServerIcon size={size} />
  {/if}
</div>
