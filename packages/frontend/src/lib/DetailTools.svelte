<style>
.detail-tools {
  max-width: 850px;
}

.tool-filter {
  margin: 0 0 12px;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  line-height: 1.7;
  overflow-wrap: anywhere;
}

.intro {
  color: var(--thv-muted);
  font-size: 12px;
  margin: 0 0 12px;
}

.callout {
  margin-top: 18px;
  padding: 12px 15px;
  border-left: 2px solid var(--thv-accent);
  background: color-mix(in srgb, var(--pd-default-text, #777) 5%, var(--pd-content-bg, transparent));
  color: var(--thv-muted);
  font-size: 11px;
}
</style>

<script lang="ts">
/**
 * The Tools section of the server detail page (VP-A): the workload's CONFIGURED tools
 * filter from the list payload (`Workload.tools`), rendered honestly.
 *
 * The list payload's `tools` field is the ToolsFilter ToolHive applies when exposing the
 * server — never a discovered inventory (payload spike §5: absent on all live workloads
 * at v0.80.0; absence means "no filter"). A real inventory would require live MCP
 * introspection, which the ToolHive API does not expose — the locked mockup's own Tools
 * callout marks its table illustrative. This section therefore renders configuration
 * only and never invents tool descriptions or an inventory.
 */
let { tools }: { tools: string[] | undefined } = $props();

/** Normalized filter entries: absent and explicitly-empty arrays both mean "no filter configured". */
const filterEntries = $derived(Array.isArray(tools) ? tools : []);
const hasFilter = $derived(filterEntries.length > 0);
</script>

<section class="detail-tools" data-testid="detail-tools">
  <h2 class="thv-details-heading text-lg font-semibold">Tools</h2>
  {#if hasFilter}
    <p class="intro">ToolHive exposes only the tools named in this workload's configured filter to MCP clients:</p>
    <ul class="tool-filter" data-testid="tools-filter-list">
      {#each filterEntries as tool, index (index)}
        <li class="mono">{tool}</li>
      {/each}
    </ul>
  {:else}
    <p class="intro" data-testid="tools-empty-state">No tool filter configured — this server exposes all its tools.</p>
  {/if}
  <div class="callout" data-testid="tools-honesty-note">
    This section shows configuration, not discovery: the workload's configured tools filter — never a live inventory.
    Listing the tools this MCP server actually provides would require live MCP introspection, which the ToolHive API
    does not expose.
  </div>
</section>
