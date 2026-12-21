<script lang="ts">
let { status }: { status: string } = $props();

const VARIANTS: Record<string, { variant: string; classes: string }> = {
  running: { variant: 'running', classes: 'status-running' },
  starting: { variant: 'pending', classes: 'status-pending' },
  pending: { variant: 'pending', classes: 'status-pending' },
};
const GREY = { variant: 'grey', classes: 'status-grey' };
const style = $derived(VARIANTS[status] ?? GREY);
</script>

<span
  data-testid="status-badge"
  aria-label={status}
  data-variant={style.variant}
  class="inline-block rounded px-2 py-0.5 text-xs font-semibold {style.classes}">{status}</span>
