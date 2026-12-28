<style>
.badge {
  display: inline-block;
  padding: 3px 7px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--pd-default-text, #777) 12%, transparent);
  font-size: 10px;
  white-space: nowrap;
}
</style>

<script lang="ts">
import type { ServerRow } from './serverTableContext';

/** The Group cell of a Servers table row (locked mockup: the group name chip). */
let { object }: { object: ServerRow } = $props();
</script>

<span class="badge">{object.workload.group ?? ''}</span>
