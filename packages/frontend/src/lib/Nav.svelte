<script lang="ts">
import { router } from 'tinro';
import { onMount } from 'svelte';

const items = [
  { label: 'Workloads', href: '/' },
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

<nav aria-label="Main" class="flex gap-1 border-b border-gray-700 px-4 py-2">
  {#each items as item (item.href)}
    <a
      href={item.href}
      aria-current={isActive(item.href) ? 'page' : undefined}
      data-active={isActive(item.href)}
      class="rounded px-3 py-1 {isActive(item.href) ? 'bg-purple-500 text-white font-semibold' : 'opacity-80'}"
      onclick={e => {
        e.preventDefault();
        router.goto(item.href);
      }}>{item.label}</a>
  {/each}
</nav>
