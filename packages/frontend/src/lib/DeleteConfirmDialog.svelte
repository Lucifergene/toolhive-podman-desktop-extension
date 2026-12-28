<style>
.delete-dialog-overlay {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  padding: 24px;
  background: color-mix(in srgb, #000 60%, transparent);
}

.delete-dialog {
  width: 620px;
  max-width: 100%;
  max-height: calc(100vh - 48px);
  overflow-y: auto;
  padding: 20px;
  border: 1px solid var(--thv-border);
  border-radius: 9px;
  background: var(--pd-content-bg, #fff);
  color: var(--pd-default-text, inherit);
}

.delete-dialog h2 {
  margin: 0 0 8px;
  font-size: 14px;
  color: var(--pd-default-text, inherit);
}

.delete-dialog-intro {
  margin: 0;
  color: var(--thv-muted);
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
import { dialogFocus } from './dialogFocus';

/**
 * The delete-confirmation modal (locked mockup): "Delete {name}?" over "Remove this
 * MCP server through ToolHive?" with Cancel and Confirm. It replaces the F1 inline
 * confirmation row after the H1-C review found that opening that row unmounted the
 * actions cell and dropped keyboard focus to `<body>`: here the modal owns the
 * keyboard — focus moves in on open, Tab wraps inside, Escape means Cancel — and every
 * close path restores focus to the row's `⋮` trigger through the shared dialogFocus
 * helper (the caller focuses that trigger before mounting so the capture records it,
 * not the menu item that is about to unmount).
 */
let {
  name,
  onConfirm,
  onCancel,
}: {
  /** The workload a Confirm would delete; appears in the title and the button labels. */
  name: string;
  /** Confirm: the caller runs its delete flow; unmounting the modal restores focus. */
  onConfirm: () => void;
  /** Cancel (also Escape): close without deleting. */
  onCancel: () => void;
} = $props();

// Focus restore: the trigger that opened this modal gets focus back when it closes
// (Confirm, Cancel and Escape all unmount it in the parent).
const focus = dialogFocus();
focus.capture();

let dialogEl = $state<HTMLDivElement | undefined>();

onMount(() => {
  dialogEl?.focus();
});

onDestroy(() => {
  focus.restore();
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

<div class="delete-dialog-overlay">
  <div
    class="delete-dialog"
    role="dialog"
    aria-modal="true"
    aria-labelledby="delete-confirm-dialog-title"
    tabindex="-1"
    data-testid="delete-confirm-dialog"
    bind:this={dialogEl}>
    <h2 id="delete-confirm-dialog-title">Delete {name}?</h2>
    <p class="delete-dialog-intro">Remove this MCP server through ToolHive?</p>
    <div class="dialog-foot">
      <button type="button" class="thv-button" aria-label="Cancel delete {name}" onclick={onCancel}>Cancel</button>
      <button type="button" class="thv-button thv-button-danger" aria-label="Confirm delete {name}" onclick={onConfirm}
        >Confirm</button>
    </div>
  </div>
</div>
