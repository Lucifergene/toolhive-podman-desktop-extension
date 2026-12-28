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
 * Page-local route tabs (VP-F, LUNA pass 2): the live Podman shell already
 * owns application navigation in its left rail, so this strip must read as a
 * section selector inside the page, not host chrome. The row paints no band
 * of its own — no background, no divider border — and the tab cluster sits at
 * the pages' own content rhythm (`px-5`, the NavPage header padding) instead
 * of flush to the webview edge. `Button type="tab"` stays the ui-svelte
 * component sanctioned for "tab-like filters and navigation"; `selected` +
 * `pressed` mark the active route, and the `nav-tab` / `nav-tab-active` hooks
 * carry the mockup's transparent-unselected / accent-selected underline
 * styling from app.css (global, because the library button's own tab tokens
 * have no standalone fallbacks and its root cannot be reached by scoped
 * styles). Routing stays tinro's through the button's onclick.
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
  <!-- VP-F: transparent strip on the page content background — no border-b band
       separating it from the page like a second header. -->
  <div class="flex flex-row items-end px-5 pt-4 pb-2">
    {#each items as item (item.href)}
      <Button
        type="tab"
        selected={isActive(item.href)}
        pressed={isActive(item.href)}
        class="nav-tab {isActive(item.href) ? 'nav-tab-active' : ''}"
        onclick={() => router.goto(item.href)}>{item.label}</Button>
    {/each}
    <!-- Subtle attribution, right-aligned within the content width (F1-07). -->
    <a class="thv-nav-attribution" href="https://github.com/stacklok/toolhive" target="_blank" rel="noopener noreferrer"
      >Powered by ToolHive</a>
  </div>
</nav>
