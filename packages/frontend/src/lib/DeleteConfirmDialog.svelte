<style>
.delete-dialog-content h2 {
  margin: 0 0 8px;
  font-size: 14px;
  color: var(--pd-default-text, inherit);
}

.delete-dialog-intro {
  margin: 0;
  color: var(--pd-content-card-text, #535051);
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
import { Button, Modal } from '@podman-desktop/ui-svelte';

/**
 * The delete-confirmation modal (locked mockup): "Delete {name}?" over "Remove this
 * MCP server through ToolHive?" with Cancel and Confirm. It replaces the F1 inline
 * confirmation row after the H1-C review found that opening that row unmounted the
 * actions cell and dropped keyboard focus to `<body>`.
 *
 * Stage 4 hosts it in the library `Modal`, which owns the shell contract the old
 * custom shell used to implement by hand: overlay + `role="dialog"`/`aria-modal`,
 * the accessible name (`name` prop → aria-label "Delete {name}?"), the Tab focus
 * trap (`tabWithinParent`), Escape → `onclose`, and the focus-restore pattern —
 * `document.activeElement` is captured at instantiation and restored on destroy,
 * exactly the `dialogFocus` timing (the caller focuses the row's ⋮ trigger before
 * mounting, so the capture records it, not the menu item that is about to
 * unmount). `focusContainer` moves focus into the dialog on open; `ignoreFocusOut`
 * keeps the old behavior that clicking the overlay does nothing — Cancel, Confirm
 * and Escape are the only close paths, and every one unmounts the modal in the
 * parent so the restore runs on all of them.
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
</script>

<Modal name={`Delete ${name}?`} focusContainer ignoreFocusOut onclose={onCancel}>
  <div class="delete-dialog-content p-5" data-testid="delete-confirm-dialog">
    <h2 id="delete-confirm-dialog-title">Delete {name}?</h2>
    <p class="delete-dialog-intro">Remove this MCP server through ToolHive?</p>
    <div class="dialog-foot">
      <Button type="secondary" aria-label="Cancel delete {name}" onclick={onCancel}>Cancel</Button>
      <Button type="danger" aria-label="Confirm delete {name}" onclick={onConfirm}>Confirm</Button>
    </div>
  </div>
</Modal>
