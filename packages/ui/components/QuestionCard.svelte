<script lang="ts">
  // Today's question. Before you answer: the prompt and a text box (drafts saved every 2 s).
  // After: your answer, and your partner's once they've answered too (the blind reveal).
  // Presentational: the host or phone app does the loading and sending.
  import type { Profile } from '@tidepool/core';
  import { countdown } from '@tidepool/core/countdown';
  import { t } from '@tidepool/core/i18n';
  import { onMount } from 'svelte';
  import type { QuestionView } from '../data/question.ts';
  import Icon from './Icon.svelte';

  let {
    question,
    partner,
    loadDraft,
    saveDraft,
    onSubmit,
    compact = false,
    titled = true,
  }: {
    question: QuestionView;
    partner: Profile | null;
    loadDraft: (day: string) => Promise<string>;
    saveDraft: (day: string, body: string) => void;
    /** Resolves to an error message, or null when sent (or queued to send). */
    onSubmit: (body: string) => Promise<string | null>;
    /** The popup: a shorter text box. */
    compact?: boolean;
    /** Show the "Today's question" label; off where the page title already says it. */
    titled?: boolean;
  } = $props();

  const MAX = 1000;
  const SHOW_COUNT_AT = 800;

  let draft = $state('');
  let loadedDay: string | null = null;
  let lastSaved = '';
  let busy = $state(false);
  let error = $state('');
  let now = $state(new Date());

  const name = $derived(partner?.displayName ?? '');
  const answered = $derived(question.myAnswer !== null || question.pending !== null);
  const left = $derived(countdown(question.rolloverAt, now));

  // Load the draft for this day (and again when the day rolls over).
  $effect(() => {
    const day = question.day;
    if (day === loadedDay) return;
    loadedDay = day;
    void loadDraft(day).then((d) => {
      if (loadedDay !== day) return;
      draft = d;
      lastSaved = d;
    });
  });

  function flushDraft() {
    if (loadedDay && draft !== lastSaved && !answered) {
      lastSaved = draft;
      saveDraft(loadedDay, draft);
    }
  }

  onMount(() => {
    const autosave = setInterval(flushDraft, 2000);
    const tick = setInterval(() => (now = new Date()), 60_000);
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushDraft();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      flushDraft();
      clearInterval(autosave);
      clearInterval(tick);
      document.removeEventListener('visibilitychange', onHide);
    };
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    const body = draft.trim();
    if (!body || busy) return;
    busy = true;
    error = '';
    const res = await onSubmit(body);
    busy = false;
    if (res) {
      error = res;
      return;
    }
    draft = '';
    if (loadedDay) {
      lastSaved = '';
      saveDraft(loadedDay, '');
    }
  }
</script>

<section class="stack q" class:compact aria-labelledby="q-{question.day}">
  <header class="head">
    <h3 class="group" class:sr-only={!titled} id="q-{question.day}">
      <Icon name="question" scale={1} />{t('question.title')}
    </h3>
    <span class="muted small">{t('question.next', { left })}</span>
  </header>

  {#if !question.prompt}
    <p class="muted">{t('question.none')}</p>
  {:else}
    <p class="prompt">{question.prompt}</p>

    {#if !answered}
      {#if question.partnerAnswered}
        <p class="nudge small">{t('question.theyAnswered', { name })}</p>
      {/if}
      <form class="stack" onsubmit={submit}>
        <label class="sr-only" for="answer-{question.day}">{t('question.label')}</label>
        <textarea
          id="answer-{question.day}"
          bind:value={draft}
          maxlength={MAX}
          rows={compact ? 2 : 4}
          placeholder={t('question.placeholder')}
          onblur={flushDraft}></textarea>
        <div class="row">
          <button class="primary" type="submit" disabled={busy || !draft.trim()}>
            {busy ? t('question.sending') : t('question.submit')}
          </button>
          {#if draft.length >= SHOW_COUNT_AT}
            <span class="small muted count" aria-live="polite">
              {t('question.counter', { n: draft.length })}
            </span>
          {/if}
        </div>
        {#if error}<p class="error small" role="alert">{error}</p>{/if}
      </form>
    {:else}
      <div class="answer mine">
        <p class="who small">{t('question.you')}</p>
        <p class="body">{question.myAnswer ?? question.pending}</p>
        {#if question.pending !== null && question.myAnswer === null}
          <p class="small muted">{t('question.pending')}</p>
        {/if}
      </div>
      {#if question.partnerAnswer !== null}
        <div class="answer theirs">
          <p class="who small">{name}</p>
          <p class="body">{question.partnerAnswer}</p>
        </div>
      {:else}
        <p class="muted small">{t('question.waiting', { name })}</p>
      {/if}
    {/if}
  {/if}
</section>

<style>
  .q {
    gap: var(--space-1);
  }
  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-1);
  }
  .group {
    display: inline-flex;
    align-items: center;
    gap: calc(3 * var(--P));
    font-family: var(--font-small);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
    color: var(--ink-soft);
    text-transform: uppercase;
    letter-spacing: var(--P);
  }
  .head > span {
    margin-left: auto;
  }
  .prompt {
    margin: 0;
    font-family: var(--font-heading);
    color: var(--ink);
  }
  .nudge {
    margin: 0;
    color: var(--partner-strong);
  }
  /* Grows with the answer, from 4 lines (2 in the popup) up to 12, then scrolls. */
  textarea {
    width: 100%;
    resize: vertical;
    field-sizing: content;
    min-height: calc(4 * var(--lh-body) + 6 * var(--P));
    max-height: calc(12 * var(--lh-body) + 6 * var(--P));
  }
  .compact textarea {
    min-height: calc(2 * var(--lh-body) + 6 * var(--P));
    max-height: calc(6 * var(--lh-body) + 6 * var(--P));
  }
  .row {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
  .count {
    margin-left: auto;
  }
  .answer {
    padding-left: calc(6 * var(--P));
    border-left: calc(2 * var(--P)) solid var(--accent);
  }
  .answer.theirs {
    border-left-color: var(--partner);
  }
  .answer p {
    margin: 0;
  }
  .who {
    color: var(--accent-strong);
  }
  .theirs .who {
    color: var(--partner-strong);
  }
  .body {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .compact .body {
    max-height: calc(60 * var(--P));
    overflow-y: auto;
  }
</style>
