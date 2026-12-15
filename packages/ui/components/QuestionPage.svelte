<script lang="ts">
  // The question page: today's card, then every past day newest first with both answers side by
  // side, and a search over questions and answers (from the local cache, so it works offline).
  import { t, type HistoryDay, type SyncService, type SyncState } from '@tidepool/core';
  import { questionView } from '../data/question.ts';
  import Card from './Card.svelte';
  import Icon from './Icon.svelte';
  import QuestionCard from './QuestionCard.svelte';

  let { sync, app }: { sync: SyncService; app: SyncState } = $props();

  let query = $state('');
  const view = $derived(questionView(app.today, app.pendingAnswer));
  const me = $derived(app.session?.userId ?? '');
  const partnerName = $derived(app.partner?.displayName ?? '');

  // Today's day is shown in the card above, not in the history.
  const past = $derived(app.history.filter((d) => d.day !== app.today?.day));
  const matches = $derived.by(() => {
    const q = query.trim().toLowerCase();
    if (!q) return past;
    return past.filter(
      (d) =>
        d.prompt.text.toLowerCase().includes(q) ||
        d.answers.some((a) => a.body.toLowerCase().includes(q)),
    );
  });

  async function submit(body: string): Promise<string | null> {
    const res = await sync.submitAnswer(body);
    return res.ok ? null : res.error.message;
  }

  const dayText = (day: string) =>
    new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${day}T12:00:00Z`));

  const mine = (d: HistoryDay) => d.answers.find((a) => a.createdBy === me) ?? null;
  const theirs = (d: HistoryDay) => d.answers.find((a) => a.createdBy !== me) ?? null;
</script>

<div class="stack page">
  <header class="glass head">
    <Icon name="question" />
    <h2>{t('question.title')}</h2>
  </header>

  {#if view}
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

  <Card>
    <section class="stack" aria-labelledby="history-h">
      <h3 class="group" id="history-h">{t('question.history')}</h3>
      {#if past.length > 0}
        <label class="sr-only" for="q-search">{t('question.search')}</label>
        <input
          id="q-search"
          type="search"
          bind:value={query}
          placeholder={t('question.search')}
          autocomplete="off"
        />
      {/if}
      {#if past.length === 0}
        <p class="muted small">{t('question.noHistory')}</p>
      {:else if matches.length === 0}
        <p class="muted small">{t('question.noMatches')}</p>
      {:else}
        <ol class="days">
          {#each matches as d (d.day)}
            {@const a = mine(d)}
            {@const b = theirs(d)}
            <li class="day">
              <p class="small muted">{dayText(d.day)}</p>
              <p class="prompt">{d.prompt.text}</p>
              <div class="pair">
                <div class="answer mine">
                  <p class="who small">{t('question.you')}</p>
                  {#if a}
                    <p class="body">{a.body}</p>
                  {:else}
                    <p class="muted small">{t('question.youDidntAnswer')}</p>
                  {/if}
                </div>
                <div class="answer theirs">
                  <p class="who small">{partnerName}</p>
                  {#if b}
                    <p class="body">{b.body}</p>
                  {:else if a}
                    <p class="muted small">{t('question.didntAnswer', { name: partnerName })}</p>
                  {:else}
                    <!-- Hidden by the reveal rule: their answer may exist, but you didn't answer. -->
                    <p class="muted small">{t('question.hidden', { name: partnerName })}</p>
                  {/if}
                </div>
              </div>
            </li>
          {/each}
        </ol>
      {/if}
    </section>
  </Card>
</div>

<style>
  .page {
    width: min(calc(520 * var(--P)), 100%);
    margin: 0 auto;
    gap: var(--space-1);
  }
  .head {
    display: flex;
    align-items: center;
    gap: calc(4 * var(--P));
    color: var(--accent-strong);
  }
  .group {
    font-family: var(--font-small);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
    color: var(--ink-soft);
    text-transform: uppercase;
    letter-spacing: var(--P);
  }
  .days {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-2);
  }
  .day {
    display: grid;
    gap: calc(3 * var(--P));
    padding-top: var(--space-2);
    border-top: var(--P) solid var(--rule);
  }
  .day:first-child {
    border-top: none;
    padding-top: 0;
  }
  .day p {
    margin: 0;
  }
  .prompt {
    font-family: var(--font-heading);
    color: var(--ink);
  }
  .pair {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(calc(160 * var(--P)), 1fr));
    gap: var(--space-1);
  }
  .answer {
    padding-left: calc(6 * var(--P));
    border-left: calc(2 * var(--P)) solid var(--accent);
  }
  .answer.theirs {
    border-left-color: var(--partner);
  }
  .who {
    color: var(--accent-strong);
  }
  .theirs .who {
    color: var(--partner);
  }
  .body {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
