<style>
.name-cell {
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
}

.name-line {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

/* The MCP glyph before the name: green only for the exact `running` status,
   muted for every other status (never inferred from transitions). */
.row-icon {
  display: inline-flex;
  flex: none;
  color: var(--thv-muted);
}

.row-icon-running {
  color: var(--thv-success);
}

.server-name {
  color: var(--pd-default-text, inherit);
  font-weight: 550;
  text-decoration: none;
  min-width: 0;
}

.server-name:hover {
  color: var(--thv-accent);
}

.status-row {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 3px;
}

.status {
  color: var(--thv-muted);
  font-size: 10px;
  text-transform: uppercase;
}

.status.warning {
  color: var(--thv-warning-text);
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
import { formatStatus } from './serverTable';
import McpServerIcon from './McpServerIcon.svelte';
import StatusInfo from './StatusInfo.svelte';

/**
 * The Name cell of a Servers table row: the MCP glyph, the detail link, the exact
 * backend status (never remapped), the status ⓘ popover (F1-05) and — moved inside
 * the row for the library Table, which cannot render extra sibling rows —
 * the transient action error with its dismiss control (was a full-width row
 * under the row in the custom table; same role="alert", testid and copy).
 *
 * Mockup fidelity: only the shared WARNING_STATUSES render in the warning
 * tone; auth_retrying is automatic recovery in progress and stays muted.
 * The glyph's color is exact-status driven: green for `running` (the host's
 * --pd-status-running green via --thv-success), muted for everything else.
 */
let { object }: { object: ServerRow } = $props();
const ctx = getContext(serverTableContextKey) as ServerTableContext;

const isWarningStatus = (status: string): boolean => WARNING_STATUSES.has(status);

function navigate(event: Event, href: string): void {
  event.preventDefault();
  ctx.navigate(href);
}
</script>

<div class="name-cell">
  <span class="name-line">
    <span
      class="row-icon {object.workload.status === 'running' ? 'row-icon-running' : ''}"
      data-testid="row-server-icon">
      <McpServerIcon />
    </span>
    <a class="server-name" href="/workloads/{object.name}" onclick={e => navigate(e, `/workloads/${object.name}`)}
      >{object.name}</a>
  </span>
  <span class="status-row">
    {#if object.deleting}
      <span class="status" data-testid="row-deleting">Deleting…</span>
    {:else}
      <span class="status {isWarningStatus(object.workload.status) ? 'warning' : ''}" data-testid="row-status"
        >{formatStatus(object.workload.status)}</span>
      {#if object.workload.status_context}
        <StatusInfo name={object.name} status={object.workload.status} context={object.workload.status_context} />
      {/if}
    {/if}
  </span>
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
