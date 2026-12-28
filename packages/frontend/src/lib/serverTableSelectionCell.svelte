<style>
.selection-cell {
  display: flex;
  justify-content: center;
  width: 100%;
}
</style>

<script lang="ts">
import { getContext } from 'svelte';
import { Checkbox } from '@podman-desktop/ui-svelte';
import { serverTableContextKey, type ServerRow, type ServerTableContext } from './serverTableContext';

/**
 * The selection cell of a Servers table row. The library Table's built-in
 * selection column is deliberately unused: its checkboxes are titled
 * `Toggle {kind}`, which would lose the per-row accessible name ("Select
 * server {name}") the tests and a11y rely on. The route's `selected` set
 * stays the single source of truth through the context callback.
 */
let { object }: { object: ServerRow } = $props();
const ctx = getContext(serverTableContextKey) as ServerTableContext;
</script>

<div class="selection-cell">
  <Checkbox
    class="justify-center"
    title="Select server {object.name}"
    checked={object.selected}
    onclick={checked => ctx.toggleRow(checked, object.name)} />
</div>
