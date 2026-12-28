<style>
.truncate {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--thv-muted);
  font-size: 11px;
}
</style>

<script lang="ts">
import type { ServerRow } from './serverTableContext';
import { workloadImage } from './serverTable';

/**
 * The Image / upstream cell of a Servers table row: containers show their
 * image (`package`), remotes the local proxy `url` (payload spike D1).
 */
let { object }: { object: ServerRow } = $props();
</script>

<span class="truncate" title={workloadImage(object.workload)}>{workloadImage(object.workload)}</span>
