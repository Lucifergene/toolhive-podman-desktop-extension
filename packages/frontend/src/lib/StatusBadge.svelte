<script lang="ts">
let { status }: { status: string } = $props();

const VARIANTS: Record<string, { variant: string; classes: string }> = {
  running: { variant: 'running', classes: 'status-running bg-green-600 text-white' },
  starting: { variant: 'pending', classes: 'status-pending bg-amber-500 text-black' },
  pending: { variant: 'pending', classes: 'status-pending bg-amber-500 text-black' },
};
const GREY = { variant: 'grey', classes: 'status-grey bg-gray-500 text-white' };
const style = $derived(VARIANTS[status] ?? GREY);
</script>

<span
  data-testid="status-badge"
  aria-label={status}
  data-variant={style.variant}
  class="inline-block rounded px-2 py-0.5 text-xs font-semibold {style.classes}">{status}</span>
