<script lang="ts" generics="K extends string">
  // A small bar of pixel icon buttons, like the mockup's section menu. It can end with one more
  // button that opens and closes something over the page.
  import type { IconName } from '../look/icons.ts';
  import Icon from './Icon.svelte';

  let {
    items,
    current,
    label,
    onPick,
    action,
  }: {
    items: readonly { key: K; icon: IconName; label: string }[];
    current: K | null;
    label: string;
    onPick: (key: K) => void;
    action?: { icon: IconName; label: string; open: boolean; onToggle: () => void } | undefined;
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
  {#if action}
    <button
      class="nb"
      class:on={action.open}
      title={action.label}
      aria-label={action.label}
      aria-expanded={action.open}
      data-actions
      onclick={action.onToggle}
    >
      <Icon name={action.icon} />
    </button>
  {/if}
</nav>

<style>
  .nav {
    /* The same chunky pixels as the icons in it. */
    --frame-w: calc(6 * var(--P));
    display: flex;
    gap: calc(2 * var(--P));
    padding: 0;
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
  .nb[aria-current='page'],
  .nb.on {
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
