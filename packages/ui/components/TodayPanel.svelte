<script lang="ts">
  // Today's question, today's snapshots, or both with today's hearts, kisses and hits, opened over
  // the beach.
  import { actionsToday, t, type Snapshot, type SyncService, type SyncState } from '@tidepool/core';
  import { questionView } from '../data/question.ts';
  import { afterLooking, readSeen, saveSeen, todayNews, type TodayPart } from '../data/today.ts';
  import Card from './Card.svelte';
  import Icon from './Icon.svelte';
  import QuestionCard from './QuestionCard.svelte';
  import SnapCard from './SnapCard.svelte';
  import SnapViewer from './SnapViewer.svelte';

  let {
    sync,
    app,
    show,
    camera = false,
    onClose,
  }: {
    sync: SyncService;
    app: SyncState;
    show: TodayPart;
    /** Phones can take the photo; the desktop only shows it. */
    camera?: boolean;
    onClose: () => void;
  } = $props();

  const view = $derived(questionView(app.today, app.pendingAnswer));
  let photo: Snapshot | null = $state(null);
  const photos = $derived(
    [app.today?.mySnapshot, app.today?.partnerSnapshot].filter((s): s is Snapshot => !!s),
  );

  const NAMES = { heart: 'action.hearts', kiss: 'action.kisses', hit: 'action.hits' } as const;
  const counts = $derived(
    app.session && app.me && app.partner
      ? actionsToday(app, app.session.userId, new Date(), app.me.timezone)
      : null,
  );

  // Whatever arrives while this is open has been seen too.
  $effect(() => {
    const news = todayNews(app, new Date());
    if (news) saveSeen(afterLooking(news, readSeen(), show));
  });

  async function submit(body: string): Promise<string | null> {
    const res = await sync.submitAnswer(body);
    return res.ok ? null : res.error.message;
  }
</script>

<div class="stack page">
  <header class="glass head">
    <Icon name={show} />
    <h2>
      {show === 'snap'
        ? t('snap.title')
        : show === 'question'
          ? t('question.title')
          : t('today.title')}
    </h2>
    <button type="button" class="close" onclick={onClose} aria-label={t('common.close')}>
      <Icon name="close" scale={1} />
    </button>
  </header>
  {#if show === 'today' && counts}
    <Card>
      <div class="counts">
        {#each ['heart', 'kiss', 'hit'] as const as action (action)}
          {@const n = counts[action]}
          <div
            role="img"
            aria-label={t('action.label', {
              action: t(NAMES[action]),
              mine: n.mine,
              name: app.partner?.displayName ?? '',
              theirs: n.theirs,
            })}
          >
            <Icon name={action} />
            <span class="mine">{n.mine}</span>
            <span class="theirs">{n.theirs}</span>
          </div>
        {/each}
      </div>
    </Card>
  {/if}
  {#if show !== 'snap' && view}
    <Card>
      <QuestionCard
        question={view}
        partner={app.partner}
        loadDraft={(day) => sync.getDraft(day)}
        saveDraft={(day, body) => void sync.saveDraft(day, body)}
        onSubmit={submit}
        titled={false}
      />
    </Card>
  {/if}
  {#if show !== 'question'}
    <Card><SnapCard {sync} {app} {camera} onPhoto={(s) => (photo = s)} /></Card>
  {/if}
</div>
<SnapViewer {sync} {app} order={photos} bind:open={photo} />

<style>
  .page {
    width: min(calc(420 * var(--P)), 100%);
    margin: 0 auto;
    gap: var(--space-1);
  }
  .head {
    display: flex;
    align-items: center;
    gap: calc(4 * var(--P));
    color: var(--accent-strong);
  }
  .close {
    display: grid;
    place-items: center;
    width: var(--hit);
    margin-left: auto;
    padding: 0;
  }
  .counts {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    justify-items: center;
  }
  .counts > div {
    display: grid;
    grid-template-columns: auto auto;
    justify-content: center;
    gap: calc(4 * var(--P)) calc(8 * var(--P));
    color: var(--ink-soft);
    font-family: var(--font-head);
    font-size: var(--fs-head);
    line-height: var(--lh-head);
  }
  .counts > div > :global(svg) {
    grid-column: 1 / -1;
    justify-self: center;
  }
  .mine {
    color: var(--accent-strong);
    text-align: right;
  }
  .theirs {
    color: var(--partner-strong);
  }
</style>
