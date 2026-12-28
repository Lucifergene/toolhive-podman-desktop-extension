<style>
.bulk-dialog-overlay {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: 24px;
  background: color-mix(in srgb, var(--pd-modal-fade, #ffffff) 60%, transparent);
}

.bulk-dialog {
  width: 620px;
  max-width: 100%;
  max-height: calc(100vh - 48px);
  overflow-y: auto;
  padding: 20px;
  border: 1px solid var(--pd-modal-border, #c8c8c8);
  border-radius: 0.75rem;
  background: var(--pd-modal-bg, #f9fafb);
  color: var(--pd-default-text, inherit);
}

.bulk-dialog h2 {
  margin: 0 0 8px;
  font-size: 14px;
  color: var(--pd-default-text, inherit);
}

.bulk-dialog-intro {
  margin: 0 0 12px;
  color: var(--pd-content-card-text, #535051);
}

.bulk-dialog h3 {
  margin: 12px 0 6px;
  font-size: 12px;
  color: var(--pd-default-text, inherit);
}

.target-list {
  margin: 0;
  padding-left: 18px;
}

.target-list li {
  margin: 2px 0;
}

.target-list .status {
  color: var(--pd-content-card-text, #535051);
  font-size: 10px;
  text-transform: uppercase;
}

.honesty-note {
  margin: 12px 0 0;
  color: var(--pd-content-card-text, #535051);
  font-size: 11px;
}

/* Mockup .dialog-foot: right-aligned action row of the modal. */
.dialog-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
}
</style>

<script lang="ts">
import { onDestroy, onMount } from 'svelte';
import { Button } from '@podman-desktop/ui-svelte';
import type { Workload } from '/@shared/src/types';
import { formatStatus } from './serverTable';

/**
 * The bulk-start preview dialog (F2-01, locked mockup flow). Shows the eligibility split of
 * the current selection — eligible targets vs rows skipped because they are already running
 * or starting — and asks ONCE: Start issues the requests (the parent then swaps to the
 * results callout; no second confirmation exists anywhere in the flow), Cancel closes and
 * leaves the selection untouched. Exact backend statuses only; an accepted start request
 * never proves authentication or health.
 */
let {
  targets,
  skipped = [],
  onConfirm,
  onCancel,
}: {
  /** Eligible workloads (every selected workload except running/starting), in table order. */
  targets: Workload[];
  /** Selected rows skipped because they are already running or starting. */
  skipped?: Workload[];
  onConfirm: () => void;
  onCancel: () => void;
} = $props();

let dialogEl = $state<HTMLDivElement | undefined>();
let previouslyFocused: Element | undefined;

onMount(() => {
  previouslyFocused = document.activeElement ?? undefined;
  dialogEl?.focus();
});

onDestroy(() => {
  if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
});

function onWindowKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault();
    onCancel();
    return;
  }
  // Focus trap, like the mockup's native <dialog>: Tab wraps inside the modal.
  if (e.key !== 'Tab' || !dialogEl) return;
  const focusables = [...dialogEl.querySelectorAll<HTMLElement>('button, [href], input, select, textarea')];
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (!first || !last) return;
  const active = document.activeElement;
  if (!dialogEl.contains(active)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  } else if (e.shiftKey && active === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}
</script>

<svelte:window onkeydown={onWindowKeydown} />

<div class="bulk-dialog-overlay">
  <div
    class="bulk-dialog"
    role="dialog"
    aria-modal="true"
    aria-labelledby="bulk-start-dialog-title"
    tabindex="-1"
    data-testid="bulk-start-dialog"
    bind:this={dialogEl}>
    <h2 id="bulk-start-dialog-title">Start selected servers?</h2>
    <p class="bulk-dialog-intro">
      Start {targets.length} selected MCP server{targets.length === 1 ? '' : 's'} through ToolHive?
    </p>
    <h3>Will start ({targets.length})</h3>
    <ul class="target-list">
      {#each targets as t (t.name)}
        <li>
          <strong>{t.name}</strong>
          <span class="status">· {formatStatus(t.status)}</span>
        </li>
      {/each}
    </ul>
    {#if skipped.length > 0}
      <h3>Skipped — already running or starting ({skipped.length})</h3>
      <ul class="target-list">
        {#each skipped as s (s.name)}
          <li>
            <strong>{s.name}</strong>
            <span class="status">· {formatStatus(s.status)}</span>
          </li>
        {/each}
      </ul>
    {/if}
    <p class="honesty-note">
      An accepted start request does not prove authentication or health — the table's refreshed status stays
      authoritative.
    </p>
    <div class="dialog-foot">
      <Button type="secondary" onclick={onCancel}>Cancel</Button>
      <button type="button" class="thv-button thv-button-primary" data-testid="confirm-bulk-start" onclick={onConfirm}
        >Start</button>
    </div>
  </div>
</div>
