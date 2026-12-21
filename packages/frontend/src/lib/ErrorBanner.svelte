<script lang="ts">
let {
  error,
  onRetry,
  pending = false,
}: { error: { name?: string; message: string }; onRetry?: () => void; pending?: boolean } = $props();
</script>

<div role="alert" class="flex items-center gap-3 rounded border border-red-600 bg-red-600/10 p-3">
  <div class="flex-1">
    <div class="font-semibold">
      {error.name === 'ToolHiveApiError' ? 'ToolHive API error' : 'Cannot reach ToolHive'}
    </div>
    <div class="text-sm opacity-80">{error.message}</div>
  </div>
  {#if onRetry}
    <button
      type="button"
      class="rounded bg-purple-500 px-3 py-1 text-white disabled:opacity-50"
      disabled={pending}
      aria-busy={pending}
      onclick={() => {
        if (!pending) onRetry();
      }}>{pending ? 'Retrying…' : 'Retry'}</button>
  {/if}
</div>
