<script lang="ts" generics="K extends string">
  // A small glass bar of pixel icon buttons, like the mockup's section menu.
  import type { IconName } from '../look/icons.ts';
  import Icon from './Icon.svelte';

  let {
    items,
    current,
    label,
    onPick,
  }: {
    items: readonly { key: K; icon: IconName; label: string }[];
    current: K | null;
    label: string;
    onPick: (key: K) => void;
  } = $props();
</script>

<nav class="glass nav" aria-label={label}>
  {#each items as item (item.key)}
    <button
      class="nb"
      title={item.label}
      aria-label={item.label}
      aria-current={current === item.key ? 'page' : undefined}
      onclick={() => onPick(item.key)}
    >
      <Icon name={item.icon} />
    </button>
  {/each}
</nav>

<style>
  .nav {
    display: flex;
    gap: calc(2 * var(--P));
    padding: var(--P) calc(3 * var(--P));
    width: fit-content;
  }
  .nb {
    position: relative;
    display: grid;
    place-items: center;
    width: var(--hit);
    height: var(--hit);
    min-height: 0;
    padding: 0;
    border: 0;
    border-image: none;
    color: var(--ink-soft);
  }
  .nb:hover {
    color: var(--ink);
  }
  .nb[aria-current='page'] {
    color: var(--accent-strong);
  }
  .nb[aria-current='page']::after {
    content: '';
    position: absolute;
    left: calc(50% - 4px);
    bottom: 2px;
    width: 8px;
    height: 2px;
    background: var(--accent-strong);
  }
</style>
