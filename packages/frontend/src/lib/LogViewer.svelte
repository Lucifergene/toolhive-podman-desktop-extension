<script lang="ts">
let { logs }: { logs: string } = $props();
let pre: HTMLPreElement | undefined = $state();

// Auto-scroll to bottom whenever the logs change.
$effect(() => {
  void logs;
  if (pre) pre.scrollTop = pre.scrollHeight;
});
</script>

{#if logs.trim() === ''}
  <div class="p-4 text-sm opacity-70" data-testid="no-logs">No logs yet</div>
{:else}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <pre
    bind:this={pre}
    role="region"
    tabindex="0"
    aria-label="Log output"
    class="max-h-[60vh] min-h-[200px] overflow-auto rounded border p-[18px] font-mono text-sm leading-[1.7] whitespace-pre-wrap">{logs}</pre>
{/if}
