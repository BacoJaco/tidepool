<script lang="ts">
  // One button for everything you can do to your partner. It turns into Heart, Kiss and Hit, each
  // with today's count for both of you, and stays that way so several in a row are easy.
  import { t } from '@tidepool/core/i18n';
  import { tick } from 'svelte';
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
  let open = $state(false);
  let error = $state('');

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

  async function act(action: Action) {
    navigator.vibrate?.(30);
    error = (await onAct(action)) ?? '';
  }

  /** The button that was clicked goes away, so the focus moves to what replaces it. */
  async function show(next: boolean, focus = true) {
    open = next;
    error = '';
    if (!focus) return;
    await tick();
    root.querySelector('button')?.focus({ preventScroll: true });
  }
</script>

<svelte:window
  onpointerdown={(e) => open && !root.contains(e.target as Node) && show(false, false)}
  onkeydown={(e) => e.key === 'Escape' && open && show(false)}
/>

<div class="wrap" bind:this={root}>
  <p class="small error" class:glass={error} role="status">{error}</p>
  {#if open}
    <div class="row" role="group" aria-label={t('action.title')}>
      {#each ACTIONS as action (action)}
        <button
          type="button"
          class="primary"
          disabled={action === 'hit' && dizzy}
          title={nameOf(action)}
          aria-label={labelOf(action)}
          onclick={() => act(action)}
        >
          <Icon name={action} scale={1.5} />
          {#if counts}
            <span class="small counts">
              <span class="mine">{counts[action].mine}</span>
              <span class="theirs">{counts[action].theirs}</span>
            </span>
          {/if}
        </button>
      {/each}
    </div>
  {:else}
    <button type="button" class="primary" aria-expanded="false" onclick={() => show(true)}>
      <Icon name="heart" scale={1} />
      <span>{t('action.title')}</span>
    </button>
  {/if}
</div>

<style>
  .wrap {
    display: grid;
    justify-items: center;
    gap: calc(4 * var(--P));
  }
  .row {
    display: flex;
    flex-wrap: nowrap;
    gap: calc(4 * var(--P));
  }
  button {
    display: inline-flex;
    align-items: center;
    gap: calc(5 * var(--P));
  }
  /* Both of your colours, like the name tags on the beach. */
  .counts {
    display: inline-flex;
    gap: var(--P);
    color: #fff;
  }
  .counts span {
    padding: 0 calc(3 * var(--P));
  }
  .mine {
    background: var(--mine);
  }
  .theirs {
    background: var(--partner);
  }
  .error {
    margin: 0;
    max-width: calc(100vw - 2 * var(--space-2));
    text-align: center;
  }
  .error:empty {
    display: none;
  }
</style>
