<script lang="ts">
  // A character drawn with the scene's pixel art, as a still image.
  import { onMount } from 'svelte';
  import { sprite, type Kind } from '../scene/sprites.ts';

  /** `scale` is art pixels (--P) per sprite pixel. */
  let { kind, scale = 3 }: { kind: Kind; scale?: number } = $props();

  let src = $state('');
  let size = $state({ w: 0, h: 0 });

  onMount(() => {
    const cv = sprite(kind, 0, 'happy');
    size = { w: cv.width * scale, h: cv.height * scale };
    src = cv.toDataURL();
  });
</script>

{#if src}
  <img
    alt=""
    {src}
    style:width="calc({size.w} * var(--P))"
    style:height="calc({size.h} * var(--P))"
  />
{/if}

<style>
  img {
    display: block;
    image-rendering: pixelated;
  }
</style>
