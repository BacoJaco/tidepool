<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children }: { children: Snippet } = $props();
</script>

<section class="card">
  {@render children()}
</section>

<style>
  .card {
    background: var(--surface-1);
    border: 1px solid color-mix(in srgb, var(--metal) 35%, transparent);
    border-radius: var(--radius-md);
    padding: var(--space-3);
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--metal) 15%, transparent);
  }
</style>
