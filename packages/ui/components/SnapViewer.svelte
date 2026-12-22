<script lang="ts">
  // A daily snapshot at full size: ←/→ to move through `order`, Esc to close, and Save.
  import { t, type Snapshot, type SyncService, type SyncState } from '@tidepool/core';
  import { downloadPhoto, PhotoLinks } from '../data/photos.svelte.ts';
  import Icon from './Icon.svelte';

  let {
    sync,
    app,
    order,
    open = $bindable(),
  }: {
    sync: SyncService;
    app: SyncState;
    order: readonly Snapshot[];
    open: Snapshot | null;
  } = $props();

  const links = new PhotoLinks(() => sync);
  $effect(() => links.want([open?.thumbPath, open?.storagePath]));

  const me = $derived(app.session?.userId ?? '');
  const name = $derived(app.partner?.displayName ?? '');
  const at = $derived(order.findIndex((s) => s.id === open?.id));
  let saveError = $state('');

  const dayText = (day: string) =>
    new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${day}T12:00:00Z`));
  const alt = (s: Snapshot) =>
    s.createdBy === me
      ? t('snap.yourPhoto', { day: dayText(s.day) })
      : t('snap.photoOf', { name, day: dayText(s.day) });

  function step(by: number) {
    const next = order[at + by];
    if (open && next) {
      open = next;
      saveError = '';
    }
  }

  function onKey(e: KeyboardEvent) {
    if (!open) return;
    if (e.key === 'Escape') open = null;
    else if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else return;
    e.preventDefault();
  }

  async function save() {
    if (!open) return;
    saveError = '';
    const url = links.urls[open.storagePath];
    const whose = open.createdBy === me ? t('snap.you') : name;
    const ok = url && (await downloadPhoto(url, `tidepool-${open.day}-${whose}.jpg`));
    if (!ok) saveError = t('snap.saveFailed');
  }
</script>

<svelte:window onkeydown={onKey} />

{#if open}
  {@const url = links.urls[open.storagePath] ?? links.urls[open.thumbPath]}
  <div
    class="lightbox"
    role="dialog"
    aria-modal="true"
    aria-label={alt(open)}
    tabindex="-1"
    onclick={(e) => e.target === e.currentTarget && (open = null)}
    onkeydown={() => {}}
  >
    <figure>
      {#if url}<img src={url} alt={alt(open)} />{/if}
      <figcaption class="glass small">
        <span>{alt(open)}</span>
        {#if order.length > 1}
          <button
            type="button"
            disabled={at <= 0}
            onclick={() => step(-1)}
            aria-label={t('snap.prev')}
          >
            ←
          </button>
          <button
            type="button"
            disabled={at >= order.length - 1}
            onclick={() => step(1)}
            aria-label={t('snap.next')}
          >
            →
          </button>
        {/if}
        <button type="button" onclick={save}>{t('snap.save')}</button>
        <button type="button" onclick={() => (open = null)} aria-label={t('common.close')}>
          <Icon name="close" scale={1} />
        </button>
        {#if saveError}<span class="error" role="alert">{saveError}</span>{/if}
      </figcaption>
    </figure>
  </div>
{/if}

<style>
  .lightbox {
    position: fixed;
    inset: 0;
    z-index: 20;
    display: grid;
    place-items: center;
    background: rgba(0, 0, 0, 0.8);
  }
  figure {
    margin: 0;
    display: grid;
    justify-items: center;
    gap: var(--space-1);
    max-width: 94vw;
  }
  img {
    max-width: 94vw;
    max-height: 80vh;
    object-fit: contain;
  }
  figcaption {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: var(--space-1);
  }
</style>
