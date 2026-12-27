<script lang="ts" module>
/** Type filter over the registry payload: `servers` (image-backed) vs `remote_servers` (URL-backed). */
export type RegistryTypeFilter = 'all' | 'local' | 'remote';
export type RegistryView = 'grid' | 'list';
</script>

<script lang="ts">
/**
 * Registry controls row (locked mockup: .registry-controls): search box, Local/Remote type
 * select and the Cards/List view toggle.
 *
 * The mockup's `Collections` option is intentionally absent: the F3-01 spike proved ToolHive
 * v0.80.0 has no collections data (docs/research/2026-12-27-thv-registry-collections-spike.md),
 * and collections must never be synthesized client-side. Re-open only if upstream grows them.
 */
let {
  query,
  typeFilter = $bindable('all'),
  view = $bindable('grid'),
  disabled = false,
  onSearchInput,
}: {
  query: string;
  typeFilter?: RegistryTypeFilter;
  view?: RegistryView;
  disabled?: boolean;
  onSearchInput: (value: string) => void;
} = $props();
</script>

<div class="registry-controls">
  <div class="registry-toolbar-left">
    <input
      type="search"
      aria-label="Search registry"
      placeholder="Search MCP servers..."
      value={query}
      disabled={disabled}
      oninput={event => onSearchInput((event.currentTarget as HTMLInputElement).value)} />
    <label class="text-sm text-[var(--thv-muted)]">
      Type
      <select aria-label="Registry type filter" bind:value={typeFilter} disabled={disabled}>
        <option value="all">All types</option>
        <option value="local">Local servers</option>
        <option value="remote">Remote servers</option>
      </select>
    </label>
  </div>
  <div class="registry-view-toggle" role="group" aria-label="Registry view">
    <button type="button" aria-pressed={view === 'grid'} onclick={() => (view = 'grid')}>Cards</button>
    <button type="button" aria-pressed={view === 'list'} onclick={() => (view = 'list')}>List</button>
  </div>
</div>
