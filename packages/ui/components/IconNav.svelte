<script lang="ts" generics="K extends string">
  // A small glass bar of pixel icon buttons, like the mockup's section menu. It can end with one
  // more button that folds a drawer out of the top of the bar.
  import type { Snippet } from 'svelte';
  import type { IconName } from '../look/icons.ts';
  import Icon from './Icon.svelte';

  let {
    items,
    current,
    label,
    onPick,
    drawer,
  }: {
    items: readonly { key: K; icon: IconName; label: string }[];
    current: K | null;
    label: string;
    onPick: (key: K) => void;
    drawer?:
      | {
          icon: IconName;
          label: string;
          content: Snippet;
          /** Called as it opens, to show the page it belongs to. */
          onOpen?: () => void;
        }
      | undefined;
  } = $props();

  let root: HTMLElement;
  let toggle: HTMLButtonElement | undefined = $state();
  let open = $state(false);

  function flip() {
    open = !open;
    if (open) drawer?.onOpen?.();
  }
  function pick(key: K) {
    open = false;
    onPick(key);
  }
  function onKey(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !open) return;
    // Focus would be lost inside the closed drawer.
    if (root.contains(document.activeElement)) toggle?.focus({ preventScroll: true });
    open = false;
  }
</script>

<svelte:window
  onpointerdown={(e) => open && !root.contains(e.target as Node) && (open = false)}
  onkeydown={onKey}
/>

<nav class="glass nav" aria-label={label} bind:this={root}>
  {#if drawer}
    <div class="drawer" class:open inert={!open}>
      <div class="inner">{@render drawer.content()}</div>
    </div>
  {/if}
  <div class="items">
    {#each items as item (item.key)}
      <button
        class="nb"
        title={item.label}
        aria-label={item.label}
        aria-current={current === item.key ? 'page' : undefined}
        onclick={() => pick(item.key)}
      >
        <Icon name={item.icon} />
      </button>
    {/each}
    {#if drawer}
      <button
        class="nb"
        class:on={open}
        title={drawer.label}
        aria-label={drawer.label}
        aria-expanded={open}
        bind:this={toggle}
        onclick={flip}
      >
        <Icon name={drawer.icon} />
      </button>
    {/if}
  </div>
</nav>

<style>
  .nav {
    padding: var(--P) calc(3 * var(--P));
    width: fit-content;
  }
  .items {
    display: flex;
    justify-content: center;
    gap: calc(2 * var(--P));
  }
  /* Slides open in steps, like everything else that moves on the beach. */
  .drawer {
    display: grid;
    grid-template-rows: 0fr;
    visibility: hidden;
    transition:
      grid-template-rows 160ms steps(6),
      visibility 160ms;
  }
  .drawer.open {
    grid-template-rows: 1fr;
    visibility: visible;
  }
  .inner {
    min-height: 0;
    overflow: hidden;
    box-shadow: inset 0 calc(-1 * var(--P)) 0 var(--rule);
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
