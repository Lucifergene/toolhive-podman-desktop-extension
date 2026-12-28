<script lang="ts">
let {
  logs,
  filtering = false,
  query = '',
}: {
  /** The log lines to display — already filtered by the page's search (see filterLogLines). */
  logs: string;
  /** True while a search query is active: an empty payload then means "no matches", not "no logs". */
  filtering?: boolean;
  /** The active search query, echoed in the no-match empty state. */
  query?: string;
} = $props();
let pre: HTMLPreElement | undefined = $state();

// Auto-scroll to bottom whenever the displayed logs change (payload refresh or search).
$effect(() => {
  void logs;
  if (pre) pre.scrollTop = pre.scrollHeight;
});
</script>

{#if logs.trim() === ''}
  {#if filtering}
    <div class="p-4 text-sm opacity-70" data-testid="no-log-matches">No log lines match “{query}”.</div>
  {:else}
    <div class="p-4 text-sm opacity-70" data-testid="no-logs">No logs yet</div>
  {/if}
{:else}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <pre
    bind:this={pre}
    role="region"
    tabindex="0"
    aria-label="Log output"
    class="max-h-[60vh] min-h-[200px] overflow-auto rounded border p-[18px] font-mono text-sm leading-[1.7] whitespace-pre-wrap">{logs}</pre>
{/if}
