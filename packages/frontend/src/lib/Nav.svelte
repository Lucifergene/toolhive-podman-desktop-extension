<style>
.thv-nav-attribution {
  margin-left: auto;
  align-self: center;
  color: var(--thv-muted);
  font-size: 11px;
  white-space: nowrap;
  text-decoration: none;
}

.thv-nav-attribution:hover {
  color: var(--thv-accent);
  text-decoration: underline;
}
</style>

<script lang="ts">
import { router } from 'tinro';
import { onMount } from 'svelte';
import { Button } from '@podman-desktop/ui-svelte';

/**
 * Top navigation on the library's own tab pattern: `Button type="tab"` is the
 * component the ui-svelte docs sanction for "tab-like filters and navigation"
 * and the one US2 already applied to the status filters, so the strip renders
 * with the host's --pd-button-tab-* / --pd-content-divider tokens instead of
 * the mockup's custom tab CSS. The strip wrapper mirrors the library Page's
 * tabs region (flex row + bottom divider); routing stays tinro's through the
 * button's onclick, and `selected` + `pressed` mark the active route with the
 * same pairing the status-filter tabs use.
 */
const items = [
  { label: 'MCP Servers', href: '/' },
  { label: 'Registry', href: '/registry' },
  { label: 'Settings', href: '/settings' },
];

let path = $state('/');
onMount(() => router.subscribe(r => (path = r.path || '/')));

function isActive(href: string): boolean {
  if (href === '/') return path === '/' || path.startsWith('/workloads');
  return path === href || path.startsWith(href + '/');
}
</script>

<nav aria-label="Main">
  <div class="flex flex-row items-end border-b border-[var(--pd-content-divider)] px-2 pt-4">
    {#each items as item (item.href)}
      <Button
        type="tab"
        selected={isActive(item.href)}
        pressed={isActive(item.href)}
        class="nav-tab {isActive(item.href) ? 'nav-tab-active' : ''}"
        onclick={() => router.goto(item.href)}>{item.label}</Button>
    {/each}
    <!-- Subtle attribution, right-aligned, exactly as the locked mockup shows it (F1-07). -->
    <a class="thv-nav-attribution" href="https://github.com/stacklok/toolhive" target="_blank" rel="noopener noreferrer"
      >Powered by ToolHive</a>
  </div>
</nav>
