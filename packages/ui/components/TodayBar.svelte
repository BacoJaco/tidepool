<script lang="ts">
  // The slim bar on the beach: where today's question and snapshots stand. Once you've both done
  // both, and you've looked, it shrinks to a check mark.
  import { t, type SyncState } from '@tidepool/core';
  import { todayDone } from '../data/today.ts';
  import Icon from './Icon.svelte';

  let {
    app,
    seenDay,
    onOpen,
  }: {
    app: SyncState;
    /** The last day whose finished answers and photos were opened on this device. */
    seenDay: string | null;
    onOpen: (what: 'question' | 'snap' | 'today') => void;
  } = $props();

  const today = $derived(app.today);
  const answered = $derived(!!today?.myAnswer || !!app.pendingAnswer);
  const snaps = $derived((today?.mySnapshot ? 1 : 0) + (today?.partnerSnapped ? 1 : 0));
  const done = $derived(todayDone(today));
  const name = $derived(app.partner?.displayName ?? '');
  const question = $derived(
    !answered
      ? t('today.answer')
      : today?.partnerAnswer
        ? t('today.bothAnswered')
        : t('today.waiting', { name }),
  );
</script>

{#if today}
  {#if done && seenDay === today.day}
    <button
      type="button"
      class="glass chip done"
      title={t('today.done')}
      aria-label={t('today.done')}
      onclick={() => onOpen('today')}
    >
      <Icon name="check" scale={1} />
    </button>
  {:else}
    <div class="bar" role="group" aria-label={t('today.title')}>
      {#if today.prompt}
        <button
          type="button"
          class="glass chip small"
          class:todo={!answered}
          class:fresh={done}
          onclick={() => onOpen('question')}
        >
          <Icon name="question" scale={1} /><span class="clip">{question}</span>
        </button>
      {/if}
      <button
        type="button"
        class="glass chip small"
        class:todo={!today.mySnapshot}
        class:fresh={done}
        aria-label={t('today.snapsLabel', { n: snaps })}
        onclick={() => onOpen('snap')}
      >
        <Icon name="snap" scale={1} />{t('today.snaps', { n: snaps })}
      </button>
    </div>
  {/if}
{/if}

<style>
  .bar {
    display: flex;
    justify-content: center;
    gap: calc(4 * var(--P));
    max-width: calc(100vw - 2 * var(--space-1));
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: calc(4 * var(--P));
    min-width: 0;
    color: var(--ink-soft);
    white-space: nowrap;
  }
  .chip:hover {
    color: var(--ink);
  }
  .chip.todo {
    color: var(--accent-strong);
  }
  .chip.fresh {
    color: var(--partner-strong);
  }
  .done {
    color: var(--accent-strong);
  }
  .clip {
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
