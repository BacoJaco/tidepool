<script lang="ts">
  // The shared bucket list: four lists of things to do together. Drag an idea (or use Alt+arrow
  // keys) to reorder it or move it to another list. Checking one off plays a small burst and
  // offers to make a scrapbook memory for it.
  import {
    BUCKET_CATEGORIES,
    inCategory,
    MAX_BUCKET_TITLE,
    t,
    type BucketCategory,
    type BucketItem,
    type MessageKey,
    type SyncService,
    type SyncState,
  } from '@tidepool/core';
  import { tick } from 'svelte';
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
    /** Start a scrapbook memory for a checked-off item. */
    onMemory: (itemId: string) => void;
    onOpenMemory: (entryId: string) => void;
  } = $props();

  const catName = (c: BucketCategory) => t(`bucket.cat.${c}` as MessageKey);
  const me = $derived(app.session?.userId ?? '');
  const whoName = (id: string | null) =>
    id === me ? (app.me?.displayName ?? '') : (app.partner?.displayName ?? '');
  const shortDate = (iso: string) =>
    new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(iso));

  // ---- Adding ----
  let drafts: Record<string, string> = $state({});
  let addError = $state('');
  async function add(e: SubmitEvent, category: BucketCategory) {
    e.preventDefault();
    const title = (drafts[category] ?? '').trim();
    if (!title) return;
    addError = '';
    const res = await sync.addBucketItem({ title, note: '', category });
    if (res.ok) drafts[category] = '';
    else addError = res.error.message;
  }

  // ---- Checking off ----
  let burst: { x: number; y: number; n: number } | null = $state(null);
  let ask: { id: string; title: string } | null = $state(null);
  async function toggle(item: BucketItem, e?: MouseEvent) {
    const done = !item.done;
    if (done && e) {
      // The item moves to Done straight away, so the burst stays where the click was.
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const n = (burst?.n ?? 0) + 1;
      burst = { x: r.left + r.width / 2, y: r.top + r.height / 2, n };
      setTimeout(() => {
        if (burst?.n === n) burst = null;
      }, 900);
    }
    if (done) announce = t('bucket.celebrate');
    const res = await sync.setBucketDone(item.id, done);
    if (res.ok && done && !item.scrapbookEntryId) ask = { id: item.id, title: item.title };
    if (!done && ask?.id === item.id) ask = null;
  }

  // ---- Editing ----
  let editing: string | null = $state(null);
  let form = $state({ title: '', note: '', category: 'someday' as BucketCategory });
  let confirming = $state(false);
  function edit(item: BucketItem) {
    editing = editing === item.id ? null : item.id;
    confirming = false;
    form = { title: item.title, note: item.note, category: item.category };
  }
  async function save(e: SubmitEvent, item: BucketItem) {
    e.preventDefault();
    const res = await sync.updateBucketItem(item.id, { title: form.title, note: form.note });
    if (!res.ok) return;
    if (form.category !== item.category) await sync.moveBucketItem(item.id, form.category, 0);
    editing = null;
  }
  async function remove(item: BucketItem) {
    await sync.deleteBucketItem(item.id);
    editing = null;
  }

  // ---- Moving (drag and drop, or Alt+arrows) ----
  let dragId: string | null = $state(null);
  let over: { category: BucketCategory; index: number } | null = $state(null);
  let announce = $state('');
  const open = (c: BucketCategory) => inCategory(app.bucket, c);
  const without = (c: BucketCategory, id: string | null) => open(c).filter((b) => b.id !== id);

  function overItem(e: DragEvent, category: BucketCategory, item: BucketItem) {
    if (!dragId) return;
    e.preventDefault();
    e.stopPropagation();
    if (item.id === dragId) return;
    const list = without(category, dragId);
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const i = list.findIndex((b) => b.id === item.id);
    over = { category, index: e.clientY > r.top + r.height / 2 ? i + 1 : i };
  }
  function overColumn(e: DragEvent, category: BucketCategory) {
    if (!dragId) return;
    e.preventDefault();
    if (over?.category !== category) over = { category, index: without(category, dragId).length };
  }
  async function drop(e: DragEvent) {
    e.preventDefault();
    const id = dragId;
    const to = over;
    dragId = over = null;
    if (id && to) await sync.moveBucketItem(id, to.category, to.index);
  }
  /** Where the drop line shows: before this item, or at the end of the column. */
  const lineBefore = (category: BucketCategory, id: string) =>
    over?.category === category && without(category, dragId)[over.index]?.id === id;
  const lineEnd = (category: BucketCategory) =>
    over?.category === category && over.index >= without(category, dragId).length;

  async function onKey(e: KeyboardEvent, item: BucketItem) {
    if (!e.altKey) return;
    const list = open(item.category);
    const i = list.findIndex((b) => b.id === item.id);
    const c = BUCKET_CATEGORIES.indexOf(item.category);
    let to: { category: BucketCategory; index: number } | null = null;
    if (e.key === 'ArrowUp' && i > 0) to = { category: item.category, index: i - 1 };
    else if (e.key === 'ArrowDown' && i < list.length - 1)
      to = { category: item.category, index: i + 1 };
    else if (e.key === 'ArrowLeft' && c > 0)
      to = { category: BUCKET_CATEGORIES[c - 1] as BucketCategory, index: 0 };
    else if (e.key === 'ArrowRight' && c < BUCKET_CATEGORIES.length - 1)
      to = { category: BUCKET_CATEGORIES[c + 1] as BucketCategory, index: 0 };
    if (!to) return;
    e.preventDefault();
    const button = e.currentTarget as HTMLElement;
    await sync.moveBucketItem(item.id, to.category, to.index);
    announce = t('bucket.moved', { list: catName(to.category) });
    // Keep focus on the item after it re-renders in its new place.
    await tick();
    (document.getElementById(`bucket-${item.id}`) ?? button).focus();
  }
</script>

<div class="stack page">
  <header class="glass head">
    <Icon name="pail" />
    <h2>{t('bucket.title')}</h2>
  </header>

  {#if ask}
    <div class="glass ask" role="status">
      <p class="small">{t('bucket.askMemory', { title: ask.title })}</p>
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
          {t('bucket.memoryYes')}
        </button>
        <button type="button" onclick={() => (ask = null)}>{t('bucket.memoryNo')}</button>
      </div>
    </div>
  {/if}
  {#if addError}<p class="error" role="alert">{addError}</p>{/if}
  <p class="sr-only" aria-live="polite">{announce}</p>
  {#if burst}
    {#key burst.n}
      <span class="burst" style:left="{burst.x}px" style:top="{burst.y}px" aria-hidden="true">
        {#each { length: 8 }, i (i)}<i style:--a="{i * 45}deg"></i>{/each}
      </span>
    {/key}
  {/if}

  <div class="board">
    {#each BUCKET_CATEGORIES as cat (cat)}
      {@const items = open(cat)}
      {@const done = inCategory(app.bucket, cat, true)}
      {@const pending = app.pendingBucket.filter((p) => p.category === cat)}
      <section
        class="panel col"
        class:target={over?.category === cat}
        aria-labelledby="bucket-h-{cat}"
        ondragover={(e) => overColumn(e, cat)}
        ondrop={drop}
      >
        <h3 id="bucket-h-{cat}" class="group">{catName(cat)}</h3>
        <form class="addrow" onsubmit={(e) => add(e, cat)}>
          <input
            bind:value={drafts[cat]}
            maxlength={MAX_BUCKET_TITLE}
            placeholder={t('bucket.addHint')}
            aria-label="{t('bucket.addHint')}: {catName(cat)}"
          />
          <button type="submit" disabled={!drafts[cat]?.trim()}>{t('bucket.add')}</button>
          <CharCount value={drafts[cat]} max={MAX_BUCKET_TITLE} />
        </form>
        <ul class="items">
          {#each pending as p (p.id)}
            <li class="item pending">
              <span class="box" aria-hidden="true"></span>
              <span class="small">{p.title} · <i>{t('bucket.pending')}</i></span>
            </li>
          {/each}
          {#each items as item (item.id)}
            <li
              class="item"
              class:dragging={dragId === item.id}
              class:line={lineBefore(cat, item.id)}
              draggable="true"
              ondragstart={(e) => {
                dragId = item.id;
                e.dataTransfer?.setData('text/plain', item.title);
                if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
              }}
              ondragend={() => (dragId = over = null)}
              ondragover={(e) => overItem(e, cat, item)}
            >
              <button
                type="button"
                class="box"
                aria-label={t('bucket.check', { title: item.title })}
                onclick={(e) => toggle(item, e)}
              ></button>
              <button
                type="button"
                id="bucket-{item.id}"
                class="title"
                aria-expanded={editing === item.id}
                title={t('bucket.drag')}
                onclick={() => edit(item)}
                onkeydown={(e) => onKey(e, item)}
              >
                {item.title}
                {#if item.note}<span class="small muted note">{item.note}</span>{/if}
              </button>
              <span class="grip" aria-hidden="true"></span>
            </li>
            {#if editing === item.id}
              <li class="editor">
                <form class="stack" onsubmit={(e) => save(e, item)}>
                  <input
                    bind:value={form.title}
                    maxlength={MAX_BUCKET_TITLE}
                    required
                    aria-label={t('book.form.title')}
                  />
                  <CharCount value={form.title} max={MAX_BUCKET_TITLE} />
                  <label class="field small">
                    {t('bucket.note')}
                    <textarea bind:value={form.note} rows="2" maxlength="2000"></textarea>
                  </label>
                  <label class="field small">
                    {t('bucket.list')}
                    <select bind:value={form.category}>
                      {#each BUCKET_CATEGORIES as c (c)}<option value={c}>
                          {catName(c)}
                        </option>{/each}
                    </select>
                  </label>
                  <div class="row">
                    <button type="submit" class="primary">{t('bucket.save')}</button>
                    {#if confirming}
                      <button type="button" class="danger" onclick={() => remove(item)}>
                        {t('bucket.deleteYes')}
                      </button>
                    {:else}
                      <button type="button" class="link" onclick={() => (confirming = true)}>
                        {t('bucket.delete')}
                      </button>
                    {/if}
                  </div>
                  {#if confirming}<p class="small">{t('bucket.deleteConfirm')}</p>{/if}
                </form>
              </li>
            {/if}
          {/each}
          {#if lineEnd(cat)}<li class="endline" aria-hidden="true"></li>{/if}
          {#if !items.length && !pending.length}
            <li class="small muted empty">{t('bucket.empty')}</li>
          {/if}
        </ul>
        {#if done.length}
          <details class="done">
            <summary class="small">{t('bucket.doneCount', { n: done.length })}</summary>
            <ul class="items">
              {#each done as item (item.id)}
                <li class="item checked">
                  <button
                    type="button"
                    class="box on"
                    aria-label={t('bucket.uncheck', { title: item.title })}
                    onclick={() => toggle(item)}
                  ></button>
                  <span class="title">
                    <s>{item.title}</s>
                    {#if item.doneAt}
                      <span class="small muted">
                        {t('bucket.doneBy', {
                          name: whoName(item.doneBy),
                          date: shortDate(item.doneAt),
                        })}
                      </span>
                    {/if}
                    {#if item.scrapbookEntryId}
                      {@const entryId = item.scrapbookEntryId}
                      <button
                        type="button"
                        class="link small"
                        onclick={() => onOpenMemory(entryId)}
                      >
                        {t('bucket.seeMemory')}
                      </button>
                    {:else}
                      <button type="button" class="link small" onclick={() => onMemory(item.id)}>
                        {t('bucket.memoryYes')}
                      </button>
                    {/if}
                  </span>
                </li>
              {/each}
            </ul>
          </details>
        {/if}
      </section>
    {/each}
  </div>
</div>

<style>
  .page {
    gap: var(--space-1);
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
  .board {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(calc(230 * var(--P)), 1fr));
    gap: var(--space-1);
    align-items: start;
  }
  .col {
    display: grid;
    gap: calc(4 * var(--P));
    min-width: 0;
  }
  .col.target {
    outline: var(--P) dashed var(--accent-strong);
    outline-offset: calc(-2 * var(--P));
  }
  .group {
    margin: 0;
  }
  .addrow {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: calc(3 * var(--P));
  }
  .addrow :global(.count) {
    grid-column: 1 / -1;
  }
  .addrow button {
    padding: 0 calc(4 * var(--P)) var(--P);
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
    cursor: default;
    color: var(--ink-soft);
  }
  .checked .link {
    justify-self: start;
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
