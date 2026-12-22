<script lang="ts">
  // A small icon button at the end of the top strip (Settings).
  import type { IconName } from '../look/icons.ts';
  import Icon from './Icon.svelte';

  let {
    icon,
    label,
    current = false,
    onclick,
  }: { icon: IconName; label: string; current?: boolean; onclick: () => void } = $props();
</script>

<button
  type="button"
  class="glass corner"
  title={label}
  aria-label={label}
  aria-current={current ? 'page' : undefined}
  {onclick}
>
  <Icon name={icon} scale={1} />
</button>

<style>
  .corner {
    display: grid;
    flex: none;
    place-items: center;
    min-width: var(--hit);
    color: var(--ink-soft);
  }
  .corner:hover {
    color: var(--ink);
  }
  .corner[aria-current='page'] {
    color: var(--accent-strong);
  }
</style>
