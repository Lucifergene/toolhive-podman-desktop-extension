<script lang="ts">
import { router } from 'tinro';
let { name }: { name: string } = $props();
</script>

<div class="p-4">
  <a
    href="/"
    onclick={e => {
      e.preventDefault();
      router.goto('/');
    }}>← Back to workloads</a>
  <h1 class="text-2xl">{name}</h1>
</div>
