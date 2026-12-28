<style>
.name-cell {
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
}

/* D06: the native name-column composition — the 28px status tile beside a
     name + status text block, instead of a bare glyph inline with the name
     and the status line floating under it. */
.name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.name-block {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

/* D10 (S2): native resource names are normal-weight 12px body text — the
     custom 550 weight is retired. */
.server-name {
  color: var(--pd-default-text, inherit);
  font-weight: 400;
  text-decoration: none;
  min-width: 0;
}

.server-name:hover {
  color: var(--thv-accent);
}

/* R06: 4px rhythm — the status row's gap and its offset under the name. */
.status-row {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 4px;
}

.status {
  color: var(--thv-muted);
  font-size: 10px;
  text-transform: uppercase;
}

.status.warning {
  color: var(--thv-warning-text);
}

/* R01: the hard-failure status text takes the error tone, distinct from the
   advisory warning tone above. */
.status.error {
  color: var(--thv-danger-text);
}

.row-error {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
  margin-top: 4px;
}

.row-error-dismiss {
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
}
</style>

<script lang="ts">
import { getContext } from 'svelte';
import { WARNING_STATUSES } from '/@shared/src/types';
import { serverTableContextKey, type ServerRow, type ServerTableContext } from './serverTableContext';
import { formatStatus, isErrorStatus } from './serverTable';
import StatusTile from './StatusTile.svelte';
import StatusInfo from './StatusInfo.svelte';

/**
 * The Name cell of a Servers table row: the status tile (D06: native
 * StatusIcon-equivalent geometry, exact-status driven — see StatusTile),
 * the detail link, the exact backend status (never remapped), the status
 * ⓘ popover (F1-05) and — moved inside the row for the library Table,
 * which cannot render extra sibling rows — the transient action error
 * with its dismiss control (was a full-width row under the row in the
 * custom table; same role="alert", testid and copy).
 *
 * Display tones (R01): a hard `error` takes the error tone; the remaining
 * WARNING_STATUSES (unhealthy, unknown, unauthenticated, policy_stopped)
 * keep the warning tone. `auth_retrying` is automatic recovery in progress
 * and stays muted. The tile's severity mirrors the same split (error fill
 * for `error`, degraded fill for the advisory set, green exactly for
 * `running`).
 */
let { object }: { object: ServerRow } = $props();
const ctx = getContext(serverTableContextKey) as ServerTableContext;

/** R01 display tone: error first, then the advisory warning set. */
function statusToneClass(status: string): string {
  if (isErrorStatus(status)) return 'error';
  return WARNING_STATUSES.has(status) ? 'warning' : '';
}

function navigate(event: Event, href: string): void {
  event.preventDefault();
  ctx.navigate(href);
}
</script>

<div class="name-cell">
  <div class="name-row">
    <StatusTile status={object.workload.status} data-testid="row-server-icon" />
    <div class="name-block">
      <a class="server-name" href="/workloads/{object.name}" onclick={e => navigate(e, `/workloads/${object.name}`)}
        >{object.name}</a>
      <span class="status-row">
        {#if object.deleting}
          <span class="status" data-testid="row-deleting">Deleting…</span>
        {:else}
          <span class="status {statusToneClass(object.workload.status)}" data-testid="row-status"
            >{formatStatus(object.workload.status)}</span>
          {#if object.workload.status_context}
            <StatusInfo name={object.name} status={object.workload.status} context={object.workload.status_context} />
          {/if}
        {/if}
      </span>
    </div>
  </div>
  {#if object.error}
    <div role="alert" class="thv-error-text row-error" data-testid="row-error">
      {object.error}
      <button
        type="button"
        class="row-error-dismiss"
        aria-label="Dismiss error for {object.name}"
        onclick={() => ctx.dismissError(object.name)}>×</button>
    </div>
  {/if}
</div>
