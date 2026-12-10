<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    children,
    speaker,
  }: {
    children: Snippet;
    /** A name tab on the top edge, like a game's dialogue box. */
    speaker?: string;
  } = $props();
</script>

<section class="card panel" class:has-speaker={!!speaker}>
  {#if speaker}<span class="speaker small">{speaker}</span>{/if}
  {@render children()}
</section>

<style>
  .card {
    position: relative;
  }
  .has-speaker {
    margin-top: calc(16 * var(--P));
    padding-top: calc(16 * var(--P));
  }
  .speaker {
    position: absolute;
    left: calc(4 * var(--P));
    top: calc(-18 * var(--P));
    padding: 0 calc(4 * var(--P));
    color: var(--on-accent);
    border: var(--frame-w) solid transparent;
    border-image: var(--btn) 3 fill / var(--frame-w) stretch;
  }
</style>
