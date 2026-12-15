<script lang="ts">
  // Plans you're both looking forward to. The soonest one drives the countdown on the dashboard;
  // past ones move to an archive on their own.
  import {
    countdown,
    pastEvents,
    t,
    upcomingEvents,
    type EventKind,
    type MessageKey,
    type SpaceEvent,
    type SyncService,
    type SyncState,
  } from '@tidepool/core';
  import Card from './Card.svelte';
  import Icon from './Icon.svelte';

  let { sync, app }: { sync: SyncService; app: SyncState } = $props();

  const KINDS: readonly EventKind[] = ['visit', 'call', 'date', 'other'];

  let now = $state(new Date());
  $effect(() => {
    const id = setInterval(() => (now = new Date()), 60_000);
    return () => clearInterval(id);
  });

  const upcoming = $derived(upcomingEvents(app.events, now));
  const past = $derived(pastEvents(app.events, now));

  /** 'YYYY-MM-DDTHH:mm' in local time, for <input type="datetime-local">. */
  function localInput(d: Date): string {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  }
  const tomorrowEvening = () => {
    const today = new Date();
    return localInput(
      new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 19, 0, 0, 0),
    );
  };

  let editing: string | null = $state(null);
  let title = $state('');
  let when = $state(tomorrowEvening());
  let kind: EventKind = $state('visit');
  let busy = $state(false);
  let error = $state('');
  let confirming: string | null = $state(null);

  function reset() {
    editing = null;
    title = '';
    when = tomorrowEvening();
    kind = 'visit';
    error = '';
  }

  function edit(e: SpaceEvent) {
    editing = e.id;
    title = e.title;
    when = localInput(new Date(e.startsAt));
    kind = e.kind;
    error = '';
    confirming = null;
  }

  async function save(ev: SubmitEvent) {
    ev.preventDefault();
    const start = new Date(when);
    if (Number.isNaN(start.getTime())) return;
    if (!editing && start.getTime() <= Date.now()) {
      error = t('events.whenPast');
      return;
    }
    busy = true;
    error = '';
    const res = await sync.saveEvent(
      { title, startsAt: start.toISOString(), kind },
      editing ?? undefined,
    );
    busy = false;
    if (res.ok) reset();
    else error = res.error.message;
  }

  async function remove(id: string) {
    busy = true;
    const res = await sync.deleteEvent(id);
    busy = false;
    confirming = null;
    if (!res.ok) error = res.error.message;
    else if (editing === id) reset();
  }

  const dateText = (iso: string) =>
    new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  const kindLabel = (k: EventKind) => t(`events.kind.${k}` as MessageKey);
</script>

{#snippet item(e: SpaceEvent, isPast: boolean)}
  <li class="item">
    <div class="what">
      <p class="name">{e.title}</p>
      <p class="muted small">
        {kindLabel(e.kind)} · {dateText(e.startsAt)}
        {#if !isPast}· <span class="left">
            {t('events.in', { left: countdown(e.startsAt, now) })}
          </span>{/if}
      </p>
    </div>
    {#if confirming === e.id}
      <button type="button" class="danger" disabled={busy} onclick={() => remove(e.id)}>
        {t('events.deleteConfirm')}
      </button>
      <button type="button" onclick={() => (confirming = null)}>{t('common.cancel')}</button>
    {:else}
      {#if !isPast}
        <button type="button" class="link" onclick={() => edit(e)}>{t('events.edit')}</button>
      {/if}
      <button type="button" class="link" onclick={() => (confirming = e.id)}>
        {t('events.delete')}
      </button>
    {/if}
  </li>
{/snippet}

<div class="stack page">
  <header class="glass head">
    <Icon name="calendar" />
    <h2>{t('events.title')}</h2>
  </header>

  <Card>
    <form class="stack" onsubmit={save}>
      <h3 class="group">{editing ? t('events.editing') : t('events.add')}</h3>
      <label class="field">
        {t('events.what')}
        <input
          bind:value={title}
          maxlength="80"
          required
          placeholder={t('events.whatHint')}
          autocomplete="off"
        />
      </label>
      <div class="two">
        <label class="field">
          {t('events.when')}
          <input type="datetime-local" bind:value={when} required />
        </label>
        <label class="field">
          {t('events.kind')}
          <select bind:value={kind}>
            {#each KINDS as k (k)}<option value={k}>{kindLabel(k)}</option>{/each}
          </select>
        </label>
      </div>
      <div class="row">
        <button class="primary" type="submit" disabled={busy || !title.trim()}>
          {busy ? t('common.saving') : t('common.save')}
        </button>
        {#if editing}
          <button type="button" onclick={reset}>{t('common.cancel')}</button>
        {/if}
      </div>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
    </form>
  </Card>

  <Card>
    <section class="stack" aria-labelledby="upcoming-h">
      <h3 class="group" id="upcoming-h">{t('events.upcoming')}</h3>
      {#if upcoming.length === 0}
        <p class="muted small">{t('events.none')}</p>
      {:else}
        <ul class="list">
          {#each upcoming as e (e.id)}{@render item(e, false)}{/each}
        </ul>
      {/if}
      {#if past.length > 0}
        <details>
          <summary class="small muted">{t('events.past', { n: past.length })}</summary>
          <ul class="list">
            {#each past as e (e.id)}{@render item(e, true)}{/each}
          </ul>
        </details>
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
  .two {
    display: grid;
    grid-template-columns: 3fr 2fr;
    gap: var(--space-1);
  }
  /* Form actions: full width like Profile's Save; a Cancel beside it gets the same size. */
  .row {
    display: flex;
    gap: var(--space-1);
  }
  .row button {
    flex: 1;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-1);
  }
  .item {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    padding-top: var(--space-1);
    border-top: var(--P) solid var(--rule);
  }
  .item:first-child {
    border-top: none;
    padding-top: 0;
  }
  .what {
    flex: 1;
  }
  .what p {
    margin: 0;
  }
  .left {
    color: var(--accent-strong);
  }
  summary {
    cursor: pointer;
    margin-bottom: var(--space-1);
  }
  select {
    width: 100%;
  }
</style>
