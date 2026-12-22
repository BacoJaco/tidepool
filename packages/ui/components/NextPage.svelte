<script lang="ts">
  // Next: everything you want to do, in one list. Something with a date is a plan and counts down
  // under Coming up; without one it waits under Someday, where you can drag it (or use Alt+arrow
  // keys) to reorder. Checking something off plays a small burst and offers to make a memory.
  import {
    comingUp,
    countdown,
    finished,
    ideas,
    MAX_BUCKET_TITLE,
    t,
    type BucketItem,
    type SyncService,
    type SyncState,
  } from '@tidepool/core';
  import { tick } from 'svelte';
  import { localDateTime } from '../data/dates.ts';
  import CharCount from './CharCount.svelte';
  import Icon from './Icon.svelte';

  let {
    sync,
    app,
    onMemory,
    onOpenMemory,
  }: {
    sync: SyncService;
    app: SyncState;
    /** Start a memory for something you did. */
    onMemory: (itemId: string) => void;
    onOpenMemory: (entryId: string) => void;
  } = $props();

  let now = $state(new Date());
  $effect(() => {
    const id = setInterval(() => (now = new Date()), 60_000);
    return () => clearInterval(id);
  });

  const plans = $derived(comingUp(app.bucket, now));
  const open = $derived(ideas(app.bucket));
  const done = $derived(finished(app.bucket, now));
  const pendingPlans = $derived(app.pendingBucket.filter((p) => p.dueAt));
  const pendingIdeas = $derived(app.pendingBucket.filter((p) => !p.dueAt));
  const me = $derived(app.session?.userId ?? '');
  const whoName = (id: string | null) =>
    id === me ? (app.me?.displayName ?? '') : (app.partner?.displayName ?? '');
  const shortDate = (iso: string) =>
    new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(iso));
  const dateText = (iso: string) =>
    new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));

  /** A date field's value as ISO, null when empty, or undefined when it isn't a date. */
  function readWhen(value: string): string | null | undefined {
    if (!value) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
  }
  const tomorrowEvening = () => {
    const d = new Date();
    return localDateTime(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 19));
  };

  // ---- Adding ----
  let title = $state('');
  let when = $state('');
  let dated = $state(false);
  let busy = $state(false);
  let error = $state('');
  function toggleDate() {
    dated = !dated;
    when = dated ? tomorrowEvening() : '';
    error = '';
  }
  async function add(e: SubmitEvent) {
    e.preventDefault();
    if (!title.trim() || busy) return;
    const dueAt = readWhen(when);
    if (dueAt === undefined || (dated && (!dueAt || Date.parse(dueAt) <= Date.now()))) {
      error = t('next.whenPast');
      return;
    }
    busy = true;
    error = '';
    const res = await sync.addBucketItem({ title, note: '', dueAt });
    busy = false;
    if (!res.ok) {
      error = res.error.message;
      return;
    }
    title = when = '';
    dated = false;
  }

  // ---- Checking off ----
  let burst: { x: number; y: number; n: number } | null = $state(null);
  let ask: { id: string; title: string } | null = $state(null);
  async function toggle(item: BucketItem, e?: MouseEvent) {
    const check = !item.done;
    if (check && e) {
      // The item moves to Done straight away, so the burst stays where the click was.
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const n = (burst?.n ?? 0) + 1;
      burst = { x: r.left + r.width / 2, y: r.top + r.height / 2, n };
      setTimeout(() => {
        if (burst?.n === n) burst = null;
      }, 900);
    }
    if (check) announce = t('next.celebrate');
    const res = await sync.setBucketDone(item.id, check);
    if (res.ok && check && !item.scrapbookEntryId) ask = { id: item.id, title: item.title };
    if (!check && ask?.id === item.id) ask = null;
  }

  // ---- Editing ----
  let editing: string | null = $state(null);
  let form = $state({ title: '', note: '', when: '' });
  let formError = $state('');
  let confirming = $state(false);
  function edit(item: BucketItem) {
    editing = editing === item.id ? null : item.id;
    confirming = false;
    formError = '';
    form = {
      title: item.title,
      note: item.note,
      when: item.dueAt ? localDateTime(new Date(item.dueAt)) : '',
    };
  }
  async function save(e: SubmitEvent, item: BucketItem) {
    e.preventDefault();
    const dueAt = readWhen(form.when);
    if (dueAt === undefined) return;
    // The field has no seconds, so an untouched date must not count as a change.
    const same = item.dueAt && form.when === localDateTime(new Date(item.dueAt));
    if (!same && dueAt && Date.parse(dueAt) <= Date.now()) {
      formError = t('next.whenPast');
      return;
    }
    const res = await sync.updateBucketItem(item.id, {
      title: form.title,
      note: form.note,
      ...(same ? {} : { dueAt }),
    });
    if (res.ok) editing = null;
    else formError = res.error.message;
  }
  async function remove(item: BucketItem) {
    const res = await sync.deleteBucketItem(item.id);
    if (res.ok) editing = null;
    else formError = res.error.message;
  }

  // ---- Reordering ideas (drag and drop, or Alt+arrows) ----
  let dragId: string | null = $state(null);
  let over: number | null = $state(null);
  let announce = $state('');
  const without = $derived(open.filter((b) => b.id !== dragId));

  function overItem(e: DragEvent, item: BucketItem) {
    if (!dragId) return;
    e.preventDefault();
    e.stopPropagation();
    if (item.id === dragId) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const i = without.findIndex((b) => b.id === item.id);
    over = e.clientY > r.top + r.height / 2 ? i + 1 : i;
  }
  async function drop(e: DragEvent) {
    e.preventDefault();
    const id = dragId;
    const to = over;
    dragId = over = null;
    if (id && to !== null) await sync.moveBucketItem(id, to);
  }
  async function onKey(e: KeyboardEvent, item: BucketItem) {
    if (!e.altKey) return;
    const i = open.findIndex((b) => b.id === item.id);
    const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1;
    if (i < 0 || to < 0 || to >= open.length) return;
    e.preventDefault();
    await sync.moveBucketItem(item.id, to);
    announce = t('next.moved', { n: to + 1, total: open.length });
    // Keep focus on the idea after it re-renders in its new place.
    await tick();
    document.getElementById(`next-${item.id}`)?.focus();
  }
</script>

{#snippet editor(item: BucketItem)}
  <form class="stack editor" onsubmit={(e) => save(e, item)}>
    <input
      bind:value={form.title}
      maxlength={MAX_BUCKET_TITLE}
      required
      aria-label={t('next.what')}
    />
    <CharCount value={form.title} max={MAX_BUCKET_TITLE} />
    <label class="field small">
      {t('next.when')}
      <span class="when">
        <input type="datetime-local" bind:value={form.when} />
        {#if form.when}
          <button type="button" onclick={() => (form.when = '')}>{t('next.noDate')}</button>
        {/if}
      </span>
    </label>
    <label class="field small">
      {t('next.note')}
      <textarea bind:value={form.note} rows="2" maxlength="2000"></textarea>
    </label>
    <div class="row">
      <button type="submit" class="primary">{t('common.save')}</button>
      {#if confirming}
        <button type="button" class="danger" onclick={() => remove(item)}>
          {t('next.deleteYes')}
        </button>
      {:else}
        <button type="button" class="link" onclick={() => (confirming = true)}>
          {t('next.delete')}
        </button>
      {/if}
    </div>
    {#if formError}<p class="error small" role="alert">{formError}</p>{/if}
  </form>
{/snippet}

{#snippet pending(items: typeof app.pendingBucket)}
  {#each items as p (p.id)}
    <li class="item pending">
      <span class="box" aria-hidden="true"></span>
      <span class="small">{p.title} · <i>{t('next.pending')}</i></span>
    </li>
  {/each}
{/snippet}

{#snippet check(item: BucketItem)}
  <button
    type="button"
    class="box"
    aria-label={t('next.check', { title: item.title })}
    onclick={(e) => toggle(item, e)}
  ></button>
{/snippet}

<div class="stack page">
  <header class="glass head">
    <Icon name="calendar" />
    <h2>{t('nav.next')}</h2>
  </header>

  <form class="panel add" onsubmit={add}>
    <div class="addrow">
      <input
        bind:value={title}
        maxlength={MAX_BUCKET_TITLE}
        placeholder={t('next.addHint')}
        aria-label={t('next.addHint')}
        autocomplete="off"
      />
      <button
        type="button"
        class="square"
        class:on={dated}
        aria-pressed={dated}
        title={t('next.addDate')}
        aria-label={t('next.addDate')}
        onclick={toggleDate}
      >
        <Icon name="calendar" scale={1} />
      </button>
      <button type="submit" class="primary" disabled={busy || !title.trim()}>
        {t('next.add')}
      </button>
    </div>
    {#if dated}
      <input type="datetime-local" bind:value={when} required aria-label={t('next.when')} />
    {/if}
    <CharCount value={title} max={MAX_BUCKET_TITLE} />
    {#if error}<p class="error small" role="alert">{error}</p>{/if}
  </form>

  {#if ask}
    <div class="glass ask" role="status">
      <p class="small">{t('next.askMemory', { title: ask.title })}</p>
      <div class="row">
        <button
          type="button"
          class="primary"
          onclick={() => {
            const id = ask?.id;
            ask = null;
            if (id) onMemory(id);
          }}
        >
          {t('next.memoryYes')}
        </button>
        <button type="button" onclick={() => (ask = null)}>{t('next.memoryNo')}</button>
      </div>
    </div>
  {/if}
  <p class="sr-only" aria-live="polite">{announce}</p>
  {#if burst}
    {#key burst.n}
      <span class="burst" style:left="{burst.x}px" style:top="{burst.y}px" aria-hidden="true">
        {#each { length: 8 }, i (i)}<i style:--a="{i * 45}deg"></i>{/each}
      </span>
    {/key}
  {/if}

  <div class="panel lists">
    <section aria-labelledby="next-soon">
      <h3 class="group" id="next-soon">{t('next.comingUp')}</h3>
      <ul class="items">
        {@render pending(pendingPlans)}
        {#each plans as item (item.id)}
          <li class="item">
            {@render check(item)}
            <button
              type="button"
              class="title"
              aria-expanded={editing === item.id}
              onclick={() => edit(item)}
            >
              {item.title}
              <span class="small muted">{dateText(item.dueAt)}</span>
              {#if item.note}<span class="small muted note">{item.note}</span>{/if}
            </button>
            <span class="left small">{t('next.in', { left: countdown(item.dueAt, now) })}</span>
          </li>
          {#if editing === item.id}<li>{@render editor(item)}</li>{/if}
        {/each}
        {#if !plans.length && !pendingPlans.length}
          <li class="small muted empty">{t('next.nothingPlanned')}</li>
        {/if}
      </ul>
    </section>

    <section aria-labelledby="next-someday">
      <h3 class="group" id="next-someday">{t('next.someday')}</h3>
      <ul
        class="items"
        ondragover={(e) => {
          if (!dragId) return;
          e.preventDefault();
          over ??= without.length;
        }}
        ondrop={drop}
      >
        {@render pending(pendingIdeas)}
        {#each open as item (item.id)}
          <li
            class="item"
            class:dragging={dragId === item.id}
            class:line={over !== null && without[over]?.id === item.id}
            draggable="true"
            ondragstart={(e) => {
              dragId = item.id;
              e.dataTransfer?.setData('text/plain', item.title);
              if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
            }}
            ondragend={() => (dragId = over = null)}
            ondragover={(e) => overItem(e, item)}
          >
            {@render check(item)}
            <button
              type="button"
              id="next-{item.id}"
              class="title"
              aria-expanded={editing === item.id}
              title={t('next.drag')}
              onclick={() => edit(item)}
              onkeydown={(e) => onKey(e, item)}
            >
              {item.title}
              {#if item.note}<span class="small muted note">{item.note}</span>{/if}
            </button>
            <span class="grip" aria-hidden="true"></span>
          </li>
          {#if editing === item.id}<li>{@render editor(item)}</li>{/if}
        {/each}
        {#if over !== null && over >= without.length}<li
            class="endline"
            aria-hidden="true"
          ></li>{/if}
        {#if !open.length && !pendingIdeas.length}
          <li class="small muted empty">{t('next.noIdeas')}</li>
        {/if}
      </ul>
    </section>

    {#if done.length}
      <details class="done">
        <summary class="small">{t('next.doneCount', { n: done.length })}</summary>
        <ul class="items">
          {#each done as item (item.id)}
            <li class="item checked">
              {#if item.done}
                <button
                  type="button"
                  class="box on"
                  aria-label={t('next.uncheck', { title: item.title })}
                  onclick={() => toggle(item)}
                ></button>
              {:else}{@render check(item)}{/if}
              <div class="what">
                <button
                  type="button"
                  class="title"
                  aria-expanded={editing === item.id}
                  onclick={() => edit(item)}
                >
                  {#if item.done}<s>{item.title}</s>{:else}{item.title}{/if}
                </button>
                <span class="small muted">
                  {#if item.done && item.doneAt}
                    {t('next.doneBy', { name: whoName(item.doneBy), date: shortDate(item.doneAt) })}
                  {:else if item.dueAt}{dateText(item.dueAt)}{/if}
                </span>
                {#if item.scrapbookEntryId}
                  {@const entryId = item.scrapbookEntryId}
                  <button type="button" class="link small" onclick={() => onOpenMemory(entryId)}>
                    {t('next.seeMemory')}
                  </button>
                {:else}
                  <button type="button" class="link small" onclick={() => onMemory(item.id)}>
                    {t('next.memoryYes')}
                  </button>
                {/if}
              </div>
            </li>
            {#if editing === item.id}<li>{@render editor(item)}</li>{/if}
          {/each}
        </ul>
      </details>
    {/if}
  </div>
</div>

<style>
  .page {
    width: min(calc(460 * var(--P)), 100%);
    margin: 0 auto;
    gap: var(--space-1);
  }
  .add,
  .lists {
    display: grid;
    gap: calc(4 * var(--P));
  }
  .lists {
    gap: var(--space-2);
  }
  .add p {
    margin: 0;
  }
  .addrow {
    display: grid;
    grid-template-columns: 1fr auto auto;
    gap: calc(3 * var(--P));
  }
  .addrow input {
    min-width: 0;
  }
  .square {
    display: grid;
    place-items: center;
    width: var(--hit);
    padding: 0;
  }
  .square.on {
    color: var(--accent-strong);
  }
  .when {
    display: flex;
    flex-wrap: wrap;
    gap: calc(3 * var(--P));
  }
  .when input {
    flex: 1;
  }
  .group {
    margin: 0 0 calc(2 * var(--P));
    font-family: var(--font-small);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
    color: var(--ink-soft);
    text-transform: uppercase;
    letter-spacing: var(--P);
  }
  .left {
    color: var(--accent-strong);
    white-space: nowrap;
  }
  .what {
    display: grid;
    justify-items: start;
    min-width: 0;
  }
  .what .link {
    min-height: 0;
    padding: 0;
  }
  .head {
    display: flex;
    align-items: center;
    gap: calc(4 * var(--P));
    color: var(--accent-strong);
  }
  .ask p {
    margin: 0 0 calc(3 * var(--P));
  }
  .addrow :global(.count) {
    grid-column: 1 / -1;
  }
  .items {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: calc(2 * var(--P));
  }
  .item {
    position: relative;
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: start;
    gap: calc(4 * var(--P));
    padding: calc(2 * var(--P)) 0;
    border-top: var(--P) solid transparent;
  }
  .item.line {
    border-top-color: var(--accent-strong);
  }
  .endline {
    height: 0;
    border-top: var(--P) solid var(--accent-strong);
  }
  .item.dragging {
    opacity: 0.4;
  }
  .item.pending {
    opacity: 0.65;
  }
  .box {
    flex: none;
    width: calc(12 * var(--P));
    height: calc(12 * var(--P));
    min-height: 0;
    margin-top: calc(2 * var(--P));
    padding: 0;
    border: calc(2 * var(--P)) solid var(--ink-soft);
    border-image: none;
    background: none;
  }
  .box.on {
    border-color: var(--accent-strong);
    background: linear-gradient(var(--accent-strong), var(--accent-strong)) center /
      calc(4 * var(--P)) calc(4 * var(--P)) no-repeat;
  }
  .title {
    display: grid;
    gap: var(--P);
    min-height: 0;
    padding: 0;
    border: 0;
    border-image: none;
    text-align: left;
    color: var(--ink);
    overflow-wrap: anywhere;
  }
  .item[draggable='true'] .title {
    cursor: grab;
  }
  .note {
    white-space: pre-wrap;
  }
  .grip {
    width: calc(4 * var(--P));
    height: calc(10 * var(--P));
    margin-top: calc(3 * var(--P));
    background: radial-gradient(var(--ink-soft) 40%, transparent 41%) 0 0 / calc(2 * var(--P))
      calc(2 * var(--P));
    opacity: 0.6;
    cursor: grab;
  }
  .checked .title {
    color: var(--ink-soft);
  }
  .editor {
    padding: calc(3 * var(--P)) 0 calc(4 * var(--P));
  }
  .empty {
    padding: calc(2 * var(--P)) 0;
  }
  .done summary {
    cursor: pointer;
    color: var(--ink-soft);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1);
  }
  /* The check-off burst: eight pixel squares flying out from the box. */
  .burst {
    position: fixed;
    z-index: 30;
    pointer-events: none;
  }
  .burst i {
    position: absolute;
    width: calc(3 * var(--P));
    height: calc(3 * var(--P));
    background: var(--accent);
    animation: fly 0.8s steps(8) forwards;
  }
  .burst i:nth-child(even) {
    background: var(--partner);
  }
  @keyframes fly {
    from {
      transform: rotate(var(--a)) translateX(0);
      opacity: 1;
    }
    to {
      transform: rotate(var(--a)) translateX(calc(22 * var(--P)));
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .burst {
      display: none;
    }
  }
</style>
