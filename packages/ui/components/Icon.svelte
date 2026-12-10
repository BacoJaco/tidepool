<script lang="ts">
  import { iconPath, type IconName } from '../look/icons.ts';

  let { name, size = 24 }: { name: IconName; size?: number } = $props();
</script>

<svg viewBox="0 0 12 12" width={size} height={size} shape-rendering="crispEdges" aria-hidden="true">
  <path fill="currentColor" d={iconPath(name)} />
</svg>

<style>
  svg {
    display: block;
    flex: none;
  }
</style>
