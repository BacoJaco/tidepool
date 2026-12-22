<script lang="ts">
  // A rainbow over your character: send a kiss, a heart or a hit. It stays open, so several in a
  // row are easy.
  import { t } from '@tidepool/core/i18n';
  import { onMount } from 'svelte';
  import { ARCH, ARCH_H, ARCH_W } from '../look/arch.ts';
  import Icon from './Icon.svelte';

  type Action = 'kiss' | 'heart' | 'hit';

  let {
    x,
    y,
    width,
    dizzy = false,
    onAct,
    onClose,
  }: {
    /** The top of your character's name tag, and how wide the beach is, in CSS pixels. */
    x: number;
    y: number;
    width: number;
    /** Your partner was hit too often and can't be hit for now. */
    dizzy?: boolean;
    onAct: (action: Action) => void;
    onClose: () => void;
  } = $props();

  /** Left to right. */
  const ACTIONS: readonly Action[] = ['kiss', 'heart', 'hit'];

  let root: HTMLDivElement;
  let w = $state(0);
  const left = $derived(Math.max(4, Math.min(x - w / 2, width - w - 4)));

  const nameOf = (action: Action) =>
    t(action === 'hit' && dizzy ? 'action.dizzy' : `action.${action}`);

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
  class="arch"
  role="group"
  aria-label={t('action.title')}
  bind:this={root}
  bind:offsetWidth={w}
  style:--w={ARCH_W}
  style:--h={ARCH_H}
  style:left="{left}px"
  style:top="{y}px"
>
  {#each ACTIONS as action, i (action)}
    {@const part = ARCH.parts[i]!}
    <button
      type="button"
      disabled={action === 'hit' && dizzy}
      title={nameOf(action)}
      aria-label={nameOf(action)}
      style:clip-path={part.clip}
      onclick={() => act(action)}
    >
      <svg viewBox="0 0 {ARCH_W} {ARCH_H}" shape-rendering="crispEdges" aria-hidden="true">
        <path fill="currentColor" d={part.fill} />
      </svg>
      <span
        class="icon"
        style:left="calc({2 * (part.x - 6)} * var(--P))"
        style:top="calc({2 * (part.y - 6)} * var(--P))"
      >
        <Icon name={action} />
      </span>
    </button>
  {/each}
  <svg viewBox="0 0 {ARCH_W} {ARCH_H}" shape-rendering="crispEdges" aria-hidden="true">
    <path fill="var(--frame-hi)" d={ARCH.light} />
    <path fill="var(--frame-shade)" d={ARCH.shade + ARCH.rule} />
    <path fill="var(--frame-line)" d={ARCH.line} />
  </svg>
</div>

<style>
  .arch {
    position: absolute;
    z-index: 2;
    width: calc(2 * var(--w) * var(--P));
    height: calc(2 * var(--h) * var(--P));
    transform: translateY(calc(-100% - 2 * var(--P)));
    pointer-events: none;
    animation: pop 120ms steps(3);
  }
  @keyframes pop {
    from {
      transform: translateY(calc(-100% + 6 * var(--P)));
    }
  }
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  /* The button's own colour paints its part of the rainbow; the icon has its own. */
  button,
  button:disabled {
    position: absolute;
    inset: 0;
    min-height: 0;
    padding: 0;
    border: 0;
    border-image: none;
    background: none;
    color: var(--glass);
    opacity: 1;
    pointer-events: auto;
  }
  .icon {
    position: absolute;
    color: var(--ink-soft);
  }
  button:disabled .icon {
    opacity: 0.35;
  }
  @media (hover: hover) {
    button:hover:not(:disabled) {
      color: color-mix(in srgb, var(--accent) 35%, var(--glass));
    }
    button:hover:not(:disabled) .icon {
      color: var(--accent-strong);
    }
  }
  /* The outline would be clipped, so the whole part takes your colour instead. */
  button:focus-visible,
  button:active:not(:disabled) {
    outline: none;
    color: var(--accent);
  }
  button:focus-visible .icon,
  button:active:not(:disabled) .icon {
    color: var(--on-accent);
  }
</style>
