<script lang="ts">
  import { iconPath, type IconName } from '../look/icons.ts';

  /** `scale` is screen pixels per icon pixel, in art pixels (--P). */
  let { name, scale = 2 }: { name: IconName; scale?: number } = $props();
</script>

<svg
  viewBox="0 0 12 12"
  style:width="calc({12 * scale} * var(--P))"
  style:height="calc({12 * scale} * var(--P))"
  shape-rendering="crispEdges"
  aria-hidden="true"
>
  <path fill="currentColor" d={iconPath(name)} />
</svg>

<style>
  svg {
    display: block;
    flex: none;
  }
</style>
