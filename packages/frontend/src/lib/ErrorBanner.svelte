<script lang="ts">
let {
  error,
  onRetry,
  pending = false,
  retryLabel = 'Retry',
  pendingLabel = 'Retrying…',
}: {
  error: { name?: string; message: string };
  onRetry?: () => void;
  pending?: boolean;
  /** Override when the action is more than a retry (e.g. "Start server" in connect-only mode). */
  retryLabel?: string;
  pendingLabel?: string;
} = $props();
</script>

<div role="alert" class="thv-card thv-alert-error flex items-center gap-3 p-3">
  <div class="flex-1">
    <div class="font-semibold" data-alert-title>
      {error.name === 'ToolHiveApiError' ? 'ToolHive API error' : 'Cannot reach ToolHive'}
    </div>
    <div class="text-sm opacity-80">{error.message}</div>
  </div>
  {#if onRetry}
    <!-- Kept native (library-styled via .thv-button-primary): the library Button's
         inProgress spinner adds an aria-labelled element that changes the button's
         accessible name, which the tests select on. -->
    <button
      type="button"
      class="thv-button thv-button-primary"
      disabled={pending}
      aria-busy={pending}
      onclick={() => {
        if (!pending) onRetry();
      }}>{pending ? pendingLabel : retryLabel}</button>
  {/if}
</div>
