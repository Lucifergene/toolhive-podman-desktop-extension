<style>
.row-actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 4px;
  flex-wrap: nowrap;
  width: 100%;
  padding-right: 16px;
}

.icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 6px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.icon-button:hover:not(:disabled) {
  background: color-mix(in srgb, var(--pd-default-text, #777) 10%, transparent);
}

.icon-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* D12: the host icon family (FontAwesome solid via svelte-fa — the same
     faPlay/faStop glyphs native row actions use) replaces the hand-drawn
     stroke-only SVGs. The svg element is svelte-fa's own, so the sizing rule
     goes through :global; the FA path fills with currentColor, and the height
     drives the width through the glyph's aspect ratio. */
.icon-button :global(svg) {
  width: auto;
  height: 14px;
}
</style>

<script lang="ts">
import { faPlay, faRotateRight, faStop } from '@fortawesome/free-solid-svg-icons';
import { Fa } from 'svelte-fa';
import { getContext } from 'svelte';
import { serverTableContextKey, type ServerRow, type ServerTableContext } from './serverTableContext';
import RowMenu from './RowMenu.svelte';

/**
 * The Actions cell of a Servers table row: Start/Stop (mutually exclusive by
 * status), Restart (disabled while stopped), and the ⋮ overflow menu. Markup,
 * accessible names and disabled semantics are carried over verbatim from the
 * custom table — the e2e smoke selects `button[aria-label^="Start "]` and the
 * H1-C focus contract runs through RowMenu's trigger.
 */
let { object }: { object: ServerRow } = $props();
const ctx = getContext(serverTableContextKey) as ServerTableContext;

const locked = (): boolean => object.busy || object.deleting;
</script>

<div class="row-actions">
  {#if object.workload.status === 'stopped'}
    <button
      type="button"
      class="icon-button"
      aria-label="Start {object.name}"
      title="Start {object.name}"
      disabled={locked()}
      onclick={() => ctx.runAction(object.name, 'start')}>
      <Fa icon={faPlay} />
    </button>
  {:else}
    <button
      type="button"
      class="icon-button"
      aria-label="Stop {object.name}"
      title="Stop {object.name}"
      disabled={locked()}
      onclick={() => ctx.runAction(object.name, 'stop')}>
      <Fa icon={faStop} />
    </button>
  {/if}
  <button
    type="button"
    class="icon-button"
    aria-label="Restart server {object.name}"
    title="Restart server {object.name}"
    disabled={locked() || object.workload.status === 'stopped'}
    onclick={() => ctx.runAction(object.name, 'restart')}>
    <Fa icon={faRotateRight} />
  </button>
  <RowMenu
    name={object.name}
    onDelete={() => ctx.requestDelete(object.name)}
    onEdit={object.editable ? () => ctx.openEdit(object.name) : undefined}
    onOpenContainer={object.workload.remote === true ? undefined : view => ctx.openContainerView(object.name, view)} />
</div>
