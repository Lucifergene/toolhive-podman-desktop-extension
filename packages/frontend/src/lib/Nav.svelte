<script lang="ts">
import { router } from 'tinro';
import { onMount } from 'svelte';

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

<nav aria-label="Main" class="thv-nav">
  {#each items as item (item.href)}
    <a
      href={item.href}
      aria-current={isActive(item.href) ? 'page' : undefined}
      data-active={isActive(item.href)}
      class="thv-nav-link"
      onclick={e => {
        e.preventDefault();
        router.goto(item.href);
      }}>{item.label}</a>
  {/each}
</nav>
