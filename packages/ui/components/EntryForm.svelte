<script lang="ts">
  // New or edited scrapbook memory. Saving creates the entry first, then its photos upload one by
  // one in the background (each with its own status and Retry), so a slow photo never blocks the
  // rest and leaving the page doesn't cancel anything.
  import {
    MAX_ENTRY_PHOTOS,
    t,
    type MessageKey,
    type ScrapbookEntry,
    type SyncService,
    type SyncState,
  } from '@tidepool/core';
  import { PhotoLinks } from '../data/photos.svelte.ts';
  import TagInput from './TagInput.svelte';

  let {
    sync,
    app,
    entry = null,
    initialFiles = [],
    prefill = null,
    onDone,
    onCancel,
  }: {
    sync: SyncService;
    app: SyncState;
    /** The entry to edit; null for a new one. */
    entry?: ScrapbookEntry | null;
    /** Photos dropped before the form opened. */
    initialFiles?: readonly File[];
    /** Starting title, note and tags for a new memory (e.g. from a bucket-list item). */
    prefill?: { title: string; note: string; tags: readonly string[] } | null;
    /** Called with the entry id after saving. */
    onDone: (id: string) => void;
    onCancel?: () => void;
  } = $props();

  const links = new PhotoLinks(() => sync, 'scrapbook');
  const uid = $props.id();

  const todayLocal = () => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };

  // Start from the entry being edited (later changes to it don't overwrite what you typed).
  const start = (() => entry ?? prefill)();
  let happenedOn = $state((() => entry?.happenedOn)() ?? todayLocal());
  let title = $state(start?.title ?? '');
  let note = $state(start?.note ?? '');
  let tags: string[] = $state([...(start?.tags ?? [])]);
  let files: File[] = $state([...(() => initialFiles)()]);
  let previews = $derived(files.map((f) => URL.createObjectURL(f)));
  let busy = $state(false);
  let error = $state('');
  let dragging = $state(false);

  // The live entry (photos added or removed elsewhere show up here too).
  const live = $derived(entry ? (app.scrapbook.find((e) => e.id === entry.id) ?? entry) : null);
  const uploads = $derived(entry ? app.uploads.filter((u) => u.entryId === entry.id) : []);
  const room = $derived(MAX_ENTRY_PHOTOS - (live?.photos.length ?? 0) - uploads.length);

  $effect(() => links.want(live?.photos.map((p) => p.thumbPath) ?? []));
  $effect(() => {
    const urls = previews;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  });

  function addFiles(list: FileList | readonly File[] | null | undefined) {
    const images = [...(list ?? [])].filter((f) => f.type.startsWith('image/') || f.type === '');
    files = [...files, ...images].slice(0, Math.max(0, room));
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    dragging = false;
    addFiles(e.dataTransfer?.files);
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = '';
    const res = await sync.saveEntry({ happenedOn, title, note, tags }, entry?.id);
    busy = false;
    if (!res.ok) {
      error = res.error.message;
      return;
    }
    if (files.length) sync.addPhotos(res.value.id, files);
    files = [];
    onDone(res.value.id);
  }
</script>

<form class="stack" onsubmit={save}>
  <h3 class="group">{entry ? t('book.form.edit') : t('book.form.new')}</h3>
  <div class="two">
    <label class="field">
      {t('book.form.date')}
      <input type="date" bind:value={happenedOn} required />
    </label>
    <label class="field">
      {t('book.form.title')}
      <input bind:value={title} maxlength="120" placeholder={t('book.form.titleHint')} />
    </label>
  </div>
  <label class="field">
    {t('book.form.note')}
    <textarea bind:value={note} maxlength="5000" rows="3"></textarea>
  </label>
  <div class="field">
    <label for="{uid}-tags">{t('book.form.tags')}</label>
    <TagInput id="{uid}-tags" bind:tags />
  </div>

  <div class="field">
    <span>{t('book.form.photos')}</span>
    <div
      class="drop"
      class:dragging
      role="group"
      aria-label={t('book.form.photos')}
      ondragover={(e) => {
        e.preventDefault();
        dragging = true;
      }}
      ondragleave={() => (dragging = false)}
      ondrop={onDrop}
    >
      <div class="grid">
        {#each live?.photos ?? [] as p (p.id)}
          <div class="tile">
            {#if links.urls[p.thumbPath]}<img src={links.urls[p.thumbPath]} alt="" />{/if}
            <button
              type="button"
              class="rm"
              aria-label={t('book.form.removePhoto')}
              onclick={() => void sync.deletePhoto(p)}
            >
              ×
            </button>
          </div>
        {/each}
        {#each uploads as u (u.key)}
          <div class="tile pending small" class:failed={u.status === 'failed'}>
            <span>{t(`book.upload.${u.status}` as MessageKey)}</span>
            {#if u.status === 'failed'}
              <span class="err">{u.error}</span>
              <span class="acts">
                <button type="button" class="link" onclick={() => sync.retryUpload(u.key)}>
                  {t('book.upload.retry')}
                </button>
                <button type="button" class="link" onclick={() => sync.dismissUpload(u.key)}>
                  {t('book.upload.dismiss')}
                </button>
              </span>
            {/if}
          </div>
        {/each}
        {#each files as f, i (f)}
          <div class="tile">
            <img src={previews[i]} alt={f.name} />
            <button
              type="button"
              class="rm"
              aria-label={t('book.form.removePhoto')}
              onclick={() => (files = files.filter((x) => x !== f))}
            >
              ×
            </button>
          </div>
        {/each}
      </div>
      {#if room - files.length > 0}
        <label class="pick">
          <input
            class="sr-only"
            type="file"
            accept="image/*"
            multiple
            onchange={(e) => {
              addFiles(e.currentTarget.files);
              e.currentTarget.value = '';
            }}
          />
          <span class="button">{t('book.form.pick')}</span>
          <span class="muted small">{t('book.form.drop')}</span>
        </label>
      {/if}
      <p class="muted small">{t('book.form.max')}</p>
    </div>
  </div>

  <div class="row">
    <button class="primary" type="submit" disabled={busy}>
      {busy ? t('common.saving') : t('book.form.save')}
    </button>
    {#if onCancel}<button type="button" onclick={onCancel}>{t('common.cancel')}</button>{/if}
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</form>

<style>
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
    grid-template-columns: 2fr 3fr;
    gap: var(--space-1);
  }
  textarea {
    width: 100%;
    resize: vertical;
  }
  .drop {
    display: grid;
    gap: var(--space-1);
    padding: var(--space-1);
    border: var(--P) dashed var(--rule);
  }
  .drop.dragging {
    border-color: var(--accent-strong);
    background: var(--rule);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(calc(64 * var(--P)), 1fr));
    gap: calc(4 * var(--P));
  }
  .grid:empty {
    display: none;
  }
  .tile {
    position: relative;
    aspect-ratio: 1;
    background: var(--rule);
    overflow: hidden;
  }
  .tile img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .pending {
    display: grid;
    place-content: center;
    text-align: center;
    padding: calc(2 * var(--P));
    color: var(--ink-soft);
  }
  .failed {
    outline: var(--P) solid var(--danger, #d05050);
  }
  .err {
    color: var(--danger, #d05050);
  }
  .acts {
    display: flex;
    justify-content: center;
    gap: calc(3 * var(--P));
  }
  .rm {
    position: absolute;
    top: 0;
    right: 0;
    min-height: 0;
    width: calc(14 * var(--P));
    height: calc(14 * var(--P));
    padding: 0;
    line-height: 1;
  }
  .pick {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    cursor: pointer;
  }
  .pick .button {
    display: inline-block;
    padding: 0 calc(6 * var(--P));
    border: var(--frame-w) solid transparent;
    border-image: var(--btn) 3 fill / var(--frame-w) stretch;
    color: var(--on-accent);
    line-height: var(--hit);
  }
  /* Form actions: full width like Profile's Save; a Cancel beside it gets the same size. */
  .row {
    display: flex;
    gap: var(--space-1);
  }
  .row button {
    flex: 1;
  }
  p {
    margin: 0;
  }
</style>
