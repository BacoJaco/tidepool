<script lang="ts">
  // One button for everything you can do to your partner: it opens Heart, Kiss and Hit, each with
  // how many you've both sent today. It stays open, so several in a row are easy.
  import { t } from '@tidepool/core/i18n';
  import Icon from './Icon.svelte';

  type Action = 'heart' | 'kiss' | 'hit';

  let {
    onAct,
    counts,
    partnerName,
    dizzy = false,
  }: {
    /** Does it; resolves to an error message, or null when it went through. */
    onAct: (action: Action) => Promise<string | null>;
    counts: Record<Action, { mine: number; theirs: number }> | null;
    partnerName: string;
    /** Your partner was hit too often and can't be hit for now. */
    dizzy?: boolean;
  } = $props();

  const ACTIONS: readonly Action[] = ['heart', 'kiss', 'hit'];

  let root: HTMLDivElement;
  let toggle: HTMLButtonElement;
  let open = $state(false);
  let error = $state('');

  async function act(action: Action) {
    navigator.vibrate?.(30);
    error = (await onAct(action)) ?? '';
  }

  function close() {
    open = false;
    error = '';
  }
</script>

<svelte:window
  onpointerdown={(e) => open && !root.contains(e.target as Node) && close()}
  onkeydown={(e) => {
    if (e.key !== 'Escape' || !open) return;
    close();
    toggle.focus();
  }}
/>

<div class="wrap" bind:this={root}>
  {#if open}
    <div class="glass menu" id="actions" role="group" aria-label={t('action.title')}>
      {#each ACTIONS as action (action)}
        {@const off = action === 'hit' && dizzy}
        <button type="button" class="act" disabled={off} onclick={() => act(action)}>
          <Icon name={action} />
          <span>{t(off ? 'action.dizzy' : `action.${action}`)}</span>
        </button>
      {/each}
      {#if counts}
        {#each ACTIONS as action (action)}
          <p class="small count">
            {t('action.mine', { n: counts[action].mine })}<br />
            <span class="name">{partnerName}</span>
            {counts[action].theirs}
          </p>
        {/each}
      {/if}
      <p class="small error wide" role="status">{error}</p>
    </div>
  {/if}
  <button
    type="button"
    class="primary main"
    aria-expanded={open}
    aria-controls={open ? 'actions' : undefined}
    bind:this={toggle}
    onclick={() => (open ? close() : (open = true))}
  >
    <Icon name="heart" scale={1} />
    <span>{t('action.title')}</span>
  </button>
</div>

<style>
  .wrap {
    display: grid;
    justify-items: center;
    gap: calc(4 * var(--P));
  }
  .main {
    display: inline-flex;
    align-items: center;
    gap: calc(4 * var(--P));
  }
  .menu {
    display: grid;
    grid-template-columns: repeat(3, minmax(calc(52 * var(--P)), auto));
    gap: calc(2 * var(--P)) calc(4 * var(--P));
    max-width: calc(100vw - 2 * var(--space-1));
    animation: open 0.12s steps(3) both;
  }
  .act {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: calc(2 * var(--P));
    white-space: nowrap;
  }
  .count {
    margin: 0;
    text-align: center;
  }
  .name {
    display: inline-block;
    max-width: calc(48 * var(--P));
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: bottom;
  }
  .wide {
    grid-column: 1 / -1;
    margin: 0;
    text-align: center;
  }
  .wide:empty {
    display: none;
  }
  @keyframes open {
    from {
      opacity: 0;
      transform: translateY(calc(6 * var(--P)));
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .menu {
      animation: none;
    }
  }
</style>
