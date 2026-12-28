<style>
.detail-summary {
  max-width: 850px;
}

.meta {
  display: grid;
  grid-template-columns: 140px minmax(0, 1fr);
  gap: 12px;
  margin: 0;
}

.meta dt {
  color: var(--thv-muted);
}

.meta dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  line-height: 1.7;
  overflow-wrap: anywhere;
}

.endpoint-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.endpoint-input {
  flex: 1 1 200px;
  min-width: 0;
  border: 1px solid var(--thv-border);
  border-radius: 4px;
  padding: 3px 8px;
  background: var(--pd-content-bg, transparent);
  color: inherit;
}

.copy-note {
  font-size: 11px;
  color: var(--thv-success);
}

.copy-note.muted {
  color: var(--thv-muted);
}

.muted {
  color: var(--thv-muted);
}

.callout {
  margin-top: 18px;
  padding: 12px 15px;
  border-left: 2px solid var(--thv-accent);
  background: color-mix(in srgb, var(--pd-default-text, #777) 5%, var(--pd-content-bg, transparent));
  color: var(--thv-muted);
  font-size: 11px;
}

.callout h3 {
  margin: 0 0 6px;
  color: var(--pd-default-text, inherit);
  font-size: 12px;
}

.callout p {
  margin: 0 0 12px;
}

.callout-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

@media (max-width: 600px) {
  .meta {
    grid-template-columns: 1fr;
    gap: 4px;
  }

  .meta dd {
    margin-bottom: 10px;
  }
}
</style>

<script lang="ts">
import { onDestroy } from 'svelte';
import { Button } from '@podman-desktop/ui-svelte';
import type { Workload } from '/@shared/src/types';
import { formatStatus, workloadType } from './serverTable';
import {
  NO_STATUS_CONTEXT,
  UPSTREAM_UNAVAILABLE,
  formatCreatedAt,
  recoveryGuidance,
  transportLabel,
} from './detailRecovery';

/**
 * The Overview section of the server detail page (F4-01/F4-02): exact backend status and
 * full context per the locked mockup (docs/design/toolhive-ui/index.html), plus the
 * per-class Recovery callout.
 *
 * Seams — F4 implements neither action: `onReviewAuthentication` (F6) renders the
 * Unauthenticated callout's "Review authentication" button, `onReviewConfiguration` (F5)
 * renders the Policy-stopped callout's "Review configuration" button. Without the callback
 * the button is absent, never rendered dead.
 */
let {
  workload,
  status,
  upstream = undefined,
  onViewLogs,
  onReviewAuthentication = undefined,
  onReviewConfiguration = undefined,
}: {
  workload: Workload;
  /** Exact backend status (status endpoint preferred, list field as fallback). */
  status: string;
  /** Run-config-echo fetch state for the Upstream row; rendered only for remotes. */
  upstream?: { state: 'pending' } | { state: 'ready'; url: string } | { state: 'unavailable' };
  /** Switches the page to the logs viewer (MCP or proxy logs). */
  onViewLogs: (kind: 'logs' | 'proxy') => void;
  /** F6 seam: opens the remote re-auth workflow. */
  onReviewAuthentication?: () => void;
  /** F5 seam: opens the configuration review. */
  onReviewConfiguration?: () => void;
} = $props();

const remote = $derived(workload.remote === true);
const guidance = $derived(recoveryGuidance(status, remote));
const transport = $derived(transportLabel(workload));
const created = $derived(formatCreatedAt(workload.created_at));

const action = $derived(guidance.action);
const actionWired = $derived(
  !!action &&
    (action.kind === 'logs' ||
      action.kind === 'proxy-logs' ||
      (action.kind === 'review-auth' && onReviewAuthentication !== undefined) ||
      (action.kind === 'review-configuration' && onReviewConfiguration !== undefined)),
);

function runAction(): void {
  if (!action) return;
  if (action.kind === 'logs') onViewLogs('logs');
  else if (action.kind === 'proxy-logs') onViewLogs('proxy');
  else if (action.kind === 'review-auth') onReviewAuthentication?.();
  else onReviewConfiguration?.();
}

// --- Copy-URL affordance (research release gate: URL copy kept working with a fallback) ----
let copied = $state(false);
let copyFailed = $state(false);
let urlInput = $state<HTMLInputElement | undefined>();
let copiedTimer: ReturnType<typeof setTimeout> | undefined;

function flashCopied(): void {
  copied = true;
  copyFailed = false;
  if (copiedTimer) clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => (copied = false), 2000);
}

/**
 * Copy the endpoint URL: `navigator.clipboard` first, then the legacy select-and-copy
 * fallback (`execCommand`); when even that fails the URL stays selected in the input so
 * Ctrl/Cmd+C still works — the input itself is the accessible way to inspect the full value.
 */
async function copyUrl(): Promise<void> {
  const url = workload.url;
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    flashCopied();
    return;
  } catch {
    // fall through to the select-and-copy fallback
  }
  urlInput?.focus();
  urlInput?.select();
  let ok: boolean;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  if (ok) flashCopied();
  else copyFailed = true;
}

onDestroy(() => {
  if (copiedTimer) clearTimeout(copiedTimer);
});
</script>

<section class="detail-summary" data-testid="detail-overview">
  <h2 class="thv-details-heading text-lg font-semibold">Overview</h2>
  <dl class="meta">
    <dt>Endpoint</dt>
    <dd>
      {#if workload.url}
        <span class="endpoint-row">
          <input
            bind:this={urlInput}
            type="text"
            readonly
            aria-label="Workload URL"
            class="mono endpoint-input"
            value={workload.url}
            onfocus={event => event.currentTarget.select()} />
          <Button type="secondary" class="shrink-0" aria-label="Copy URL" onclick={copyUrl}>Copy</Button>
          {#if copied}<span role="status" class="copy-note">Copied</span>{/if}
          {#if copyFailed}<span role="status" class="copy-note muted">Press Ctrl/Cmd+C to copy the selected URL</span
            >{/if}
        </span>
      {:else}
        <span class="mono muted">—</span>
      {/if}
    </dd>
    {#if remote}
      <dt>Upstream</dt>
      <dd class={upstream?.state === 'ready' ? 'mono' : 'mono muted'} data-testid="upstream-value">
        {#if upstream?.state === 'ready'}
          {upstream.url}
        {:else if upstream?.state === 'unavailable'}
          {UPSTREAM_UNAVAILABLE}
        {:else}
          Loading…
        {/if}
      </dd>
    {/if}
    <dt>Type</dt>
    <dd>{workloadType(workload)}</dd>
    <dt>Transport</dt>
    <dd class={transport ? '' : 'muted'} data-testid="overview-transport">{transport || '—'}</dd>
    <dt>Group</dt>
    <dd class={workload.group ? '' : 'muted'}>{workload.group ?? '—'}</dd>
    <dt>MCP status</dt>
    <dd data-testid="overview-status">{formatStatus(status)}</dd>
    <dt>Reason</dt>
    <dd data-testid="overview-reason">{workload.status_context ?? NO_STATUS_CONTEXT}</dd>
    <dt>Created</dt>
    <dd class={created ? '' : 'muted'} data-testid="overview-created">{created ?? '—'}</dd>
  </dl>
  <div class="callout" data-testid="recovery-callout">
    <h3>Recovery</h3>
    <p>{guidance.message}</p>
    {#if actionWired}
      <div class="callout-actions">
        <button type="button" class="thv-button" data-testid="recovery-action" onclick={runAction}
          >{action?.label}</button>
      </div>
    {/if}
  </div>
</section>
