<style>
/* Mockup .callout.bulk-feedback: sits between the toolbar and the status tabs. */
.bulk-feedback {
  margin: 0 0 12px;
  padding: 12px 15px;
  border-left: 2px solid var(--thv-accent);
  background: color-mix(in srgb, var(--pd-default-text, #777) 5%, var(--pd-content-bg, transparent));
  color: var(--thv-muted);
  font-size: 11px;
}

.bulk-feedback-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.bulk-feedback strong {
  color: var(--pd-default-text, inherit);
}

/* Mockup .bulk-feedback ul/li metrics. */
.bulk-feedback ul {
  margin: 7px 0 0;
  padding-left: 18px;
}

.bulk-feedback li {
  margin: 2px 0;
}

.bulk-feedback li.error {
  color: var(--thv-danger-text);
}

.honesty-note {
  margin: 7px 0 0;
  color: var(--thv-muted);
  font-size: 11px;
}

.dismiss {
  flex: none;
  padding: 0 2px;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
}
</style>

<script lang="ts">
import type { BulkStartResult, Workload } from '/@shared/src/types';

/**
 * The bulk-start progress/results callout (F2-02, locked mockup placement: between the
 * toolbar and the status tabs). While `bulkStartWorkloads` is in flight it shows the
 * mockup progress line; once it resolves it lists the input-ordered per-item outcomes —
 * accepted means the request was ISSUED ("issued — starting"), never that the workload is
 * running, healthy or authenticated — and failed items show their displayable error message.
 * Follow-up status (starting → running) comes from the table's normal poll, not from here.
 */
let {
  targets,
  results = undefined,
  onDismiss,
}: {
  /** Confirmed targets, in request order. */
  targets: Workload[];
  /** Per-item outcomes once the call resolved; undefined while it is in flight. */
  results?: BulkStartResult[];
  onDismiss: () => void;
} = $props();

const accepted = $derived(results?.filter(r => r.accepted).length ?? 0);
const failed = $derived(results ? results.length - accepted : 0);
</script>

<div class="bulk-feedback" role="status" aria-live="polite" data-testid="bulk-start-feedback">
  <div class="bulk-feedback-head">
    {#if results}
      <strong>Start requests finished: {accepted} accepted, {failed} failed.</strong>
    {:else}
      <strong>Starting {targets.length} selected server{targets.length === 1 ? '' : 's'}…</strong>
    {/if}
    <button
      type="button"
      class="dismiss"
      aria-label="Dismiss bulk start feedback"
      data-testid="bulk-feedback-dismiss"
      onclick={onDismiss}>×</button>
  </div>
  {#if results}
    <ul>
      {#each results as r (r.name)}
        <li class={r.accepted ? '' : 'error'}>
          <strong>{r.name}:</strong>
          {r.accepted ? `Start request issued — starting.` : (r.error?.message ?? 'Start request failed.')}
        </li>
      {/each}
    </ul>
    {#if accepted > 0}
      <p class="honesty-note">
        An accepted start request does not prove authentication or health — the table's refreshed status stays
        authoritative.
      </p>
    {/if}
  {/if}
</div>
