<style>
.status-info-wrap {
  position: relative;
  display: inline-flex;
}

.status-info {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  padding: 0;
  border: 1px solid var(--thv-muted);
  border-radius: 50%;
  background: transparent;
  color: var(--thv-muted);
  font-size: 9px;
  line-height: 1;
  font-weight: 700;
  cursor: pointer;
}

.status-info:hover {
  border-color: var(--thv-accent);
  color: var(--thv-accent);
}

.status-popover {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 30;
  min-width: 240px;
  max-width: 340px;
  padding: 12px 14px;
  border: 1px solid var(--thv-border);
  border-radius: 0.5rem;
  background: var(--pd-content-bg, #fff);
  box-shadow: 0 6px 18px rgb(0 0 0 / 0.25);
  text-align: left;
}

.status-popover-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 6px;
}

.status-popover-name {
  color: var(--pd-default-text, inherit);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.status-popover-status {
  color: var(--thv-muted);
  font-size: 10px;
  text-transform: uppercase;
  white-space: nowrap;
}

.status-popover-context {
  margin: 0 0 10px;
  color: var(--thv-muted);
  overflow-wrap: anywhere;
}
</style>

<script lang="ts">
import { router } from 'tinro';
import { formatStatus } from './serverTable';

/**
 * The status ⓘ of a table row (F1-05): reveals the backend's exact `status_context` on
 * demand and links to the server detail page (/workloads/:name) for the full picture.
 * Rendered only when the workload carries a status_context (mockup behavior).
 *
 * The popover is a `role="status"` live region (PB): its content is announced when it
 * opens, so screen readers hear the status context without moving focus. Focus stays on
 * the trigger; Escape/outside click close as before. "View details" keeps landing on the
 * Overview section — the ?section=logs deep link belongs to RowMenu's View logs alone.
 */
let { name, status, context }: { name: string; status: string; context: string } = $props();

let open = $state(false);
let trigger = $state<HTMLButtonElement>();
let panel = $state<HTMLDivElement | undefined>();

function toggle() {
  open = !open;
}

function close(focus = false) {
  open = false;
  if (focus) trigger?.focus();
}

function goDetail(e: Event) {
  e.preventDefault();
  close();
  router.goto(`/workloads/${name}`);
}

$effect(() => {
  if (!open) return;
  const onDocClick = (e: MouseEvent) => {
    const target = e.target as Node;
    if (trigger?.contains(target) || panel?.contains(target)) return;
    close();
  };
  const onKeydown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close(true);
    }
  };
  const onViewportChange = () => close();
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onKeydown);
  window.addEventListener('resize', onViewportChange);
  return () => {
    document.removeEventListener('click', onDocClick);
    document.removeEventListener('keydown', onKeydown);
    window.removeEventListener('resize', onViewportChange);
  };
});
</script>

<span class="status-info-wrap">
  <button
    type="button"
    class="status-info"
    data-testid="status-info"
    aria-label="Status details for {name}"
    title="Show status details"
    aria-expanded={open}
    bind:this={trigger}
    onclick={toggle}>i</button>
  {#if open}
    <div class="status-popover" role="status" data-testid="status-popover" bind:this={panel}>
      <div class="status-popover-head">
        <span class="status-popover-name">{name}</span>
        <span class="status-popover-status">{formatStatus(status)}</span>
      </div>
      <p class="status-popover-context">{context}</p>
      <a class="thv-link" href="/workloads/{name}" onclick={goDetail}>View details →</a>
    </div>
  {/if}
</span>
