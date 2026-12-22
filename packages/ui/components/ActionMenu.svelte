<script lang="ts">
  // A speech bubble over your character: send a heart, a kiss or a hit. Under each is how many
  // you've both sent today. It stays open, so several in a row are easy.
  import { t } from '@tidepool/core/i18n';
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';

  type Action = 'heart' | 'kiss' | 'hit';

  let {
    x,
    y,
    width,
    away = false,
    counts,
    partnerName,
    dizzy = false,
    onAct,
    onClose,
  }: {
    /** Where the tail points, and how wide the beach is, in CSS pixels. */
    x: number;
    y: number;
    width: number;
    /** Your character has left its place for a moment, so there's nobody to point at. */
    away?: boolean;
    counts: Record<Action, { mine: number; theirs: number }> | null;
    partnerName: string;
    /** Your partner was hit too often and can't be hit for now. */
    dizzy?: boolean;
    onAct: (action: Action) => void;
    onClose: () => void;
  } = $props();

  const ACTIONS: readonly Action[] = ['heart', 'kiss', 'hit'];

  let root: HTMLDivElement;
  let w = $state(0);
  /** Kept inside the beach; the tail still points at your character. */
  const left = $derived(Math.max(4, Math.min(x - w / 2, width - w - 4)));

  const nameOf = (action: Action) =>
    t(action === 'hit' && dizzy ? 'action.dizzy' : `action.${action}`);
  const labelOf = (action: Action) => {
    const n = counts?.[action];
    if (!n) return nameOf(action);
    return t('action.label', {
      action: nameOf(action),
      mine: n.mine,
      name: partnerName,
      theirs: n.theirs,
    });
  };

  function act(action: Action) {
    navigator.vibrate?.(30);
    onAct(action);
  }

  onMount(() => {
    // Opened with the keyboard: carry on in here, and go back to the button afterwards.
    const from = document.activeElement;
    if (!(from instanceof HTMLElement) || !from.matches(':focus-visible')) return;
    root.querySelector('button')?.focus({ preventScroll: true });
    return () => from.focus({ preventScroll: true });
  });
</script>

<svelte:window
  onpointerdown={(e) => {
    const el = e.target as Element;
    // The button that opened it closes it by itself.
    if (!root.contains(el) && !el.closest('[data-actions]')) onClose();
  }}
  onkeydown={(e) => e.key === 'Escape' && onClose()}
/>

<div
  class="glass bubble"
  role="group"
  aria-label={t('action.title')}
  bind:this={root}
  bind:offsetWidth={w}
  style:left="{left}px"
  style:top="{y}px"
>
  {#each ACTIONS as action (action)}
    {@const n = counts?.[action]}
    <button
      type="button"
      disabled={action === 'hit' && dizzy}
      title={nameOf(action)}
      aria-label={labelOf(action)}
      onclick={() => act(action)}
    >
      <Icon name={action} />
      <span class="small counts">
        {#if n && (n.mine || n.theirs)}
          <span class="mine">{n.mine}</span>
          <span class="theirs">{n.theirs}</span>
        {/if}
      </span>
    </button>
  {/each}
  {#if !away}
    <svg
      viewBox="0 0 9 6"
      shape-rendering="crispEdges"
      aria-hidden="true"
      style:left="calc({x - left}px - 15 * var(--P))"
    >
      <path fill="var(--frame-line)" d="M0 1h9v1h-1v1h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-1h-1v-1h-1z" />
      <path fill="var(--frame-shade)" d="M1 0h7v1h-7z" />
      <path fill="var(--glass)" d="M1 1h7v1h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-1h-1z" />
    </svg>
  {/if}
</div>

<style>
  .bubble {
    /* The same chunky pixels as the icons in it. */
    --frame-w: calc(6 * var(--P));
    position: absolute;
    z-index: 2;
    display: flex;
    width: max-content;
    padding: 0;
    transform: translateY(calc(-100% - 12 * var(--P)));
    animation: pop 120ms steps(3);
  }
  @keyframes pop {
    from {
      transform: translateY(calc(-100% - 4 * var(--P)));
    }
  }
  button {
    display: grid;
    justify-items: center;
    min-width: var(--hit);
    padding: calc(2 * var(--P)) calc(5 * var(--P)) 0;
    border: 0;
    border-image: none;
    color: var(--ink-soft);
  }
  button:hover:not(:disabled) {
    color: var(--ink);
  }
  button:active:not(:disabled) {
    color: var(--accent-strong);
  }
  .counts {
    display: flex;
    gap: calc(5 * var(--P));
    height: var(--lh-small);
  }
  .mine {
    color: var(--accent-strong);
  }
  .theirs {
    color: var(--partner-strong);
  }
  svg {
    position: absolute;
    top: 100%;
    width: calc(18 * var(--P));
    height: calc(12 * var(--P));
    margin-top: calc(2 * var(--P));
  }
</style>
