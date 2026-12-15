<script lang="ts">
  // The scrapbook: memories grouped by month in a masonry grid, with search and tag filters.
  // `path` is the part of the route after /scrapbook: '' (timeline), 'new', '<id>' or '<id>/edit'.
  // Dropping photos anywhere on the timeline starts a new memory with them.
  import {
    memoryTags,
    t,
    type MessageKey,
    type ScrapbookEntry,
    type SyncService,
    type SyncState,
  } from '@tidepool/core';
  import { PhotoLinks } from '../data/photos.svelte.ts';
  import Card from './Card.svelte';
  import EntryForm from './EntryForm.svelte';
  import Icon from './Icon.svelte';

  let {
    sync,
    app,
    path,
    go,
  }: { sync: SyncService; app: SyncState; path: string; go: (path: string) => void } = $props();

  const links = new PhotoLinks(() => sync, 'scrapbook');
  const me = $derived(app.session?.userId ?? '');
  const partnerName = $derived(app.partner?.displayName ?? '');
  const meName = $derived(app.me?.displayName ?? '');

  const parts = $derived(path.split('/').filter(Boolean));
  const mode = $derived(
    parts[0] === 'new' ? 'new' : parts[0] ? (parts[1] === 'edit' ? 'edit' : 'view') : 'list',
  );
  const entry = $derived(parts[0] ? (app.scrapbook.find((e) => e.id === parts[0]) ?? null) : null);
  // 'new/bucket/<id>': a memory for a checked-off bucket-list item, linked to it once saved.
  const fromBucket = $derived(
    mode === 'new' && parts[1] === 'bucket'
      ? (app.bucket.find((b) => b.id === parts[2]) ?? null)
      : null,
  );
  async function created(id: string) {
    if (fromBucket) await sync.linkBucketMemory(fromBucket.id, id);
    go(id);
  }

  // ---- Timeline ----
  let query = $state('');
  let tag: string | null = $state(null);
  const allTags = $derived([...new Set(app.scrapbook.flatMap((e) => e.tags))].sort());
  const shown = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return app.scrapbook.filter(
      (e) =>
        (!tag || e.tags.includes(tag)) &&
        (!q ||
          e.title.toLowerCase().includes(q) ||
          e.note.toLowerCase().includes(q) ||
          e.tags.some((x) => x.includes(q))),
    );
  });
  const months = $derived.by(() => {
    const groups: { key: string; label: string; entries: ScrapbookEntry[] }[] = [];
    for (const e of shown) {
      const key = e.happenedOn.slice(0, 7);
      let g = groups.at(-1);
      if (g?.key !== key) {
        g = {
          key,
          label: new Intl.DateTimeFormat(undefined, {
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC',
          }).format(new Date(`${key}-15T12:00:00Z`)),
          entries: [],
        };
        groups.push(g);
      }
      g.entries.push(e);
    }
    return groups;
  });
  $effect(() => {
    if (mode === 'list') links.want(shown.map((e) => e.photos[0]?.thumbPath));
  });

  // Drop photos anywhere on the timeline → a new memory with them.
  let dropped: File[] = $state([]);
  let dragging = $state(false);
  function onDrop(e: DragEvent) {
    e.preventDefault();
    dragging = false;
    const files = [...(e.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    dropped = files;
    go('new');
  }

  // ---- Entry view ----
  let index = $state(0);
  let confirming = $state(false);
  let deleting = $state(false);
  $effect(() => {
    void entry?.id;
    index = 0;
    confirming = false;
  });
  const photo = $derived(entry?.photos[Math.min(index, (entry?.photos.length ?? 1) - 1)] ?? null);
  $effect(() => {
    if (mode !== 'view' || !entry) return;
    links.want(entry.photos.map((p) => p.thumbPath));
    // Full size only for the photo on screen (and the next one, so stepping is instant).
    links.want([photo?.storagePath, entry.photos[index + 1]?.storagePath]);
  });

  function onKey(e: KeyboardEvent) {
    if (mode !== 'view' || !entry || (e.target as HTMLElement).closest('input, textarea')) return;
    if (e.key === 'ArrowRight') index = Math.min(index + 1, entry.photos.length - 1);
    else if (e.key === 'ArrowLeft') index = Math.max(index - 1, 0);
    else if (e.key === 'Escape') go('');
    else return;
    e.preventDefault();
  }

  async function remove() {
    if (!entry) return;
    deleting = true;
    const res = await sync.deleteEntry(entry);
    deleting = false;
    if (res.ok) go('');
  }

  const dateText = (day: string) =>
    new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${day}T12:00:00Z`));
  const whoName = (e: ScrapbookEntry) => (e.createdBy === me ? meName : partnerName);
</script>

<svelte:window onkeydown={onKey} />

<div class="stack page">
  <header class="glass head">
    <Icon name="book" />
    <h2>{t('book.title')}</h2>
    {#if mode === 'list'}
      <button type="button" class="primary add" onclick={() => ((dropped = []), go('new'))}>
        {t('book.add')}
      </button>
    {:else}
      <button type="button" class="link add" onclick={() => go('')}>{t('book.back')}</button>
    {/if}
  </header>

  {#if mode === 'new'}
    <Card>
      {#key fromBucket?.id}
        <EntryForm
          {sync}
          {app}
          initialFiles={dropped}
          prefill={fromBucket
            ? {
                title: fromBucket.title,
                note: fromBucket.note,
                tags: memoryTags(fromBucket.category),
              }
            : null}
          onDone={created}
          onCancel={() => go('')}
        />
      {/key}
    </Card>
  {:else if mode === 'edit' && entry}
    <Card>
      {#key entry.id}
        <EntryForm {sync} {app} {entry} onDone={(id) => go(id)} onCancel={() => go(entry.id)} />
      {/key}
    </Card>
  {:else if mode === 'view' && entry}
    <Card>
      <article class="stack entry">
        {#if photo}
          <div class="stage">
            {#if links.urls[photo.storagePath] ?? links.urls[photo.thumbPath]}
              <img
                src={links.urls[photo.storagePath] ?? links.urls[photo.thumbPath]}
                alt={t('book.photoN', { n: index + 1, total: entry.photos.length })}
              />
            {/if}
            {#if entry.photos.length > 1}
              <button
                type="button"
                class="nav prev"
                aria-label={t('book.prev')}
                disabled={index === 0}
                onclick={() => (index -= 1)}
              >
                ‹
              </button>
              <button
                type="button"
                class="nav next"
                aria-label={t('book.next')}
                disabled={index >= entry.photos.length - 1}
                onclick={() => (index += 1)}
              >
                ›
              </button>
            {/if}
          </div>
          {#if entry.photos.length > 1}
            <div class="strip">
              {#each entry.photos as p, i (p.id)}
                <button
                  type="button"
                  class="mini"
                  class:on={i === index}
                  aria-label={t('book.photoN', { n: i + 1, total: entry.photos.length })}
                  onclick={() => (index = i)}
                >
                  {#if links.urls[p.thumbPath]}<img src={links.urls[p.thumbPath]} alt="" />{/if}
                </button>
              {/each}
            </div>
          {/if}
        {:else}
          <p class="muted small">{t('book.noPhotos')}</p>
        {/if}
        {#each app.uploads.filter((u) => u.entryId === entry.id) as u (u.key)}
          <p class="small muted">
            {u.name || t('book.form.photos')}: {t(`book.upload.${u.status}` as MessageKey)}
            {#if u.status === 'failed'}
              <button type="button" class="link" onclick={() => sync.retryUpload(u.key)}>
                {t('book.upload.retry')}
              </button>
            {/if}
          </p>
        {/each}
        <h3 class="title">{entry.title || t('book.untitled')}</h3>
        <p class="small muted">
          {dateText(entry.happenedOn)} ·
          <span class="by" class:theirs={entry.createdBy !== me}>
            {t('book.by', { name: whoName(entry) })}
          </span>
        </p>
        {#if entry.tags.length}
          <p class="tags small">
            {#each entry.tags as x (x)}<span>#{x}</span>{/each}
          </p>
        {/if}
        {#if entry.note}<p class="note">{entry.note}</p>{/if}
        <div class="row">
          {#if confirming}
            <p class="small">{t('book.deleteConfirm')}</p>
            <button type="button" class="danger" disabled={deleting} onclick={remove}>
              {t('book.deleteYes')}
            </button>
            <button type="button" onclick={() => (confirming = false)}>{t('common.cancel')}</button>
          {:else}
            <button type="button" onclick={() => go(`${entry.id}/edit`)}>{t('book.edit')}</button>
            <button type="button" class="link" onclick={() => (confirming = true)}>
              {t('book.delete')}
            </button>
          {/if}
        </div>
      </article>
    </Card>
  {:else}
    <div
      class="stack timeline"
      class:dragging
      role="region"
      aria-label={t('book.title')}
      ondragover={(e) => {
        if (e.dataTransfer?.types.includes('Files')) {
          e.preventDefault();
          dragging = true;
        }
      }}
      ondragleave={(e) => {
        if (e.currentTarget === e.target) dragging = false;
      }}
      ondrop={onDrop}
    >
      {#if dragging}<p class="dropnote glass">{t('book.dropHere')}</p>{/if}
      {#if app.scrapbook.length}
        <div class="panel filters">
          <input
            type="search"
            bind:value={query}
            placeholder={t('book.search')}
            aria-label={t('book.search')}
          />
          {#if allTags.length}
            <div class="chips">
              <button
                type="button"
                class="chip small"
                class:on={tag === null}
                onclick={() => (tag = null)}
              >
                {t('book.allTags')}
              </button>
              {#each allTags as x (x)}
                <button
                  type="button"
                  class="chip small"
                  class:on={tag === x}
                  onclick={() => (tag = tag === x ? null : x)}
                >
                  #{x}
                </button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
      {#if app.scrapbook.length === 0}
        <Card><p class="muted small">{t('book.none')}</p></Card>
      {:else if shown.length === 0}
        <Card><p class="muted small">{t('book.noMatches')}</p></Card>
      {/if}
      {#each months as m (m.key)}
        <section class="stack month" aria-label={m.label}>
          <h3 class="glass mlabel small">{m.label}</h3>
          <div class="masonry">
            {#each m.entries as e (e.id)}
              <button type="button" class="card" onclick={() => go(e.id)}>
                {#if e.photos[0]}
                  {#if links.urls[e.photos[0].thumbPath]}
                    <img
                      src={links.urls[e.photos[0].thumbPath]}
                      alt=""
                      loading="lazy"
                      style:aspect-ratio="{e.photos[0].width} / {e.photos[0].height}"
                    />
                  {:else}
                    <span class="ph" style:aspect-ratio="{e.photos[0].width} / {e.photos[0].height}"
                    ></span>
                  {/if}
                {/if}
                <span class="meta">
                  <span class="ctitle">
                    <i class:theirs={e.createdBy !== me} title={whoName(e)}></i>{e.title ||
                      t('book.untitled')}
                  </span>
                  <span class="small muted">
                    {dateText(e.happenedOn)}{e.photos.length > 1
                      ? ` · ${t('book.photos', { n: e.photos.length })}`
                      : ''}
                  </span>
                  {#if e.tags.length}
                    <span class="tags small">
                      {#each e.tags as x (x)}<span>#{x}</span>{/each}
                    </span>
                  {/if}
                </span>
              </button>
            {/each}
          </div>
        </section>
      {/each}
    </div>
  {/if}
</div>

<style>
  .page {
    width: min(calc(560 * var(--P)), 100%);
    margin: 0 auto;
    gap: var(--space-1);
  }
  .head {
    display: flex;
    align-items: center;
    gap: calc(4 * var(--P));
    color: var(--accent-strong);
  }
  .add {
    margin: calc(2 * var(--P)) calc(2 * var(--P)) calc(2 * var(--P)) auto;
  }
  .filters {
    display: grid;
    gap: calc(4 * var(--P));
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: calc(3 * var(--P));
  }
  .chip {
    min-height: 0;
    padding: 0 calc(5 * var(--P));
    border: var(--P) solid var(--rule);
    border-image: none;
    background: none;
    color: var(--ink-soft);
  }
  .chip.on {
    border-color: var(--accent-strong);
    color: var(--accent-strong);
  }
  .timeline {
    position: relative;
    gap: var(--space-2);
    min-height: calc(120 * var(--P));
  }
  .timeline.dragging {
    outline: calc(2 * var(--P)) dashed var(--accent-strong);
    outline-offset: calc(2 * var(--P));
  }
  .dropnote {
    position: sticky;
    top: 0;
    z-index: 2;
    margin: 0;
    text-align: center;
    color: var(--accent-strong);
  }
  .mlabel {
    justify-self: start;
    margin: 0;
    color: var(--ink-soft);
  }
  .masonry {
    columns: 3 calc(150 * var(--P));
    column-gap: var(--space-1);
  }
  /* Phones and narrow windows: one full-width column rather than two thin ones. */
  @media (max-width: 480px) {
    .masonry {
      columns: 1;
    }
  }
  .card {
    display: grid;
    width: 100%;
    margin: 0 0 var(--space-1);
    padding: 0;
    break-inside: avoid;
    text-align: left;
    min-height: 0;
    color: var(--ink);
    border: var(--frame-w) solid transparent;
    border-image: var(--panel-frame, var(--frame)) 3 fill / var(--frame-w) stretch;
  }
  .card img,
  .ph {
    display: block;
    width: 100%;
    object-fit: cover;
  }
  .ph {
    background: var(--rule);
  }
  .meta {
    display: grid;
    gap: var(--P);
    padding: calc(4 * var(--P)) calc(5 * var(--P));
  }
  .ctitle {
    display: flex;
    align-items: center;
    gap: calc(3 * var(--P));
  }
  i {
    flex: none;
    width: calc(4 * var(--P));
    height: calc(4 * var(--P));
    background: var(--accent);
  }
  i.theirs {
    background: var(--partner);
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: calc(4 * var(--P));
    margin: 0;
    color: var(--accent-strong);
  }
  .entry p {
    margin: 0;
  }
  .stage {
    position: relative;
    display: grid;
    place-items: center;
    background: rgba(0, 0, 0, 0.25);
  }
  .stage img {
    max-width: 100%;
    max-height: 60vh;
    object-fit: contain;
  }
  .nav {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    min-height: 0;
    padding: calc(6 * var(--P)) calc(4 * var(--P));
  }
  .prev {
    left: calc(4 * var(--P));
  }
  .next {
    right: calc(4 * var(--P));
  }
  .strip {
    display: flex;
    gap: calc(3 * var(--P));
    overflow-x: auto;
  }
  .mini {
    flex: none;
    width: calc(40 * var(--P));
    height: calc(40 * var(--P));
    padding: 0;
    min-height: 0;
    border: var(--P) solid transparent;
    border-image: none;
    background: var(--rule);
    opacity: 0.6;
  }
  .mini.on {
    opacity: 1;
    border-color: var(--accent-strong);
  }
  .mini img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .title {
    font-family: var(--font-heading);
    color: var(--ink);
  }
  .by {
    color: var(--accent-strong);
  }
  .by.theirs {
    color: var(--partner);
  }
  .note {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1);
  }
</style>
