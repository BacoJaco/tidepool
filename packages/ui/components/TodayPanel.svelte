<script lang="ts">
  // Today's question, today's snapshots, or both, opened over the beach.
  import { t, type Snapshot, type SyncService, type SyncState } from '@tidepool/core';
  import { questionView } from '../data/question.ts';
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
    show: 'question' | 'snap' | 'today';
    /** Phones can take the photo; the desktop only shows it. */
    camera?: boolean;
    onClose: () => void;
  } = $props();

  const view = $derived(questionView(app.today, app.pendingAnswer));
  let photo: Snapshot | null = $state(null);
  const photos = $derived(
    [app.today?.mySnapshot, app.today?.partnerSnapshot].filter((s): s is Snapshot => !!s),
  );

  async function submit(body: string): Promise<string | null> {
    const res = await sync.submitAnswer(body);
    return res.ok ? null : res.error.message;
  }
</script>

<div class="stack page">
  <header class="glass head">
    <Icon name={show === 'snap' ? 'snap' : 'question'} />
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
</style>
