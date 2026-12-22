<script lang="ts">
  // What folds out of the bottom bar: a heart, a kiss or a hit, each with today's count for you
  // both. It stays open, so several in a row are easy.
  import { t } from '@tidepool/core/i18n';
  import { ACTION_ART, artPaths, type ActionArt } from '../look/action-art.ts';

  let {
    onAct,
    counts,
    partnerName,
    dizzy = false,
  }: {
    /** Does it; resolves to an error message, or null when it went through. */
    onAct: (action: ActionArt) => Promise<string | null>;
    counts: Record<ActionArt, { mine: number; theirs: number }> | null;
    partnerName: string;
    /** Your partner was hit too often and can't be hit for now. */
    dizzy?: boolean;
  } = $props();

  const ACTIONS = Object.keys(ACTION_ART) as ActionArt[];

  let error = $state('');

  const nameOf = (action: ActionArt) =>
    t(action === 'hit' && dizzy ? 'action.dizzy' : `action.${action}`);
  const labelOf = (action: ActionArt) => {
    const n = counts?.[action];
    if (!n) return nameOf(action);
    return t('action.label', {
      action: nameOf(action),
      mine: n.mine,
      name: partnerName,
      theirs: n.theirs,
    });
  };

  async function act(action: ActionArt) {
    navigator.vibrate?.(30);
    error = (await onAct(action)) ?? '';
  }
</script>

<div class="actions" role="group" aria-label={t('action.title')}>
  {#each ACTIONS as action (action)}
    <button
      type="button"
      disabled={action === 'hit' && dizzy}
      title={nameOf(action)}
      aria-label={labelOf(action)}
      onclick={() => act(action)}
    >
      <svg viewBox="0 0 13 12" shape-rendering="crispEdges" aria-hidden="true">
        {#each artPaths(action) as path (path.color)}
          <path fill={path.color} d={path.d} />
        {/each}
      </svg>
      {#if counts}
        <span class="small counts">
          <span class="mine">{counts[action].mine}</span>
          <span class="theirs">{counts[action].theirs}</span>
        </span>
      {/if}
    </button>
  {/each}
</div>
<p class="small error" role="status">{error}</p>

<style>
  .actions {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
  }
  button {
    display: grid;
    justify-items: center;
    gap: calc(3 * var(--P));
    padding: calc(4 * var(--P)) calc(4 * var(--P)) calc(5 * var(--P));
    border: 0;
    border-image: none;
  }
  svg {
    display: block;
    width: calc(26 * var(--P));
    height: calc(24 * var(--P));
  }
  button:hover:not(:disabled) svg {
    transform: translateY(calc(-1 * var(--P)));
  }
  button:active:not(:disabled) svg {
    transform: translateY(var(--P));
  }
  /* Both of your colours, like the name tags on the beach. */
  .counts {
    display: inline-flex;
    color: #fff;
  }
  .counts span {
    min-width: calc(11 * var(--P));
    padding: 0 calc(2 * var(--P));
    text-align: center;
  }
  .mine {
    background: var(--mine);
  }
  .theirs {
    background: var(--partner);
  }
  .error {
    /* As wide as the buttons above it, however long the message is. */
    width: 0;
    min-width: 100%;
    margin: 0;
    text-align: center;
  }
  .error:empty {
    display: none;
  }
</style>
