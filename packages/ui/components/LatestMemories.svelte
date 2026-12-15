<script lang="ts">
  // A small strip of the six newest scrapbook photos (the scrapbook is newest first).
  // Tapping one shows it larger.
  import { t, type SyncService, type SyncState } from '@tidepool/core';
  import { PhotoLinks } from '../data/photos.svelte.ts';

  let { sync, app }: { sync: SyncService; app: SyncState } = $props();

  const links = new PhotoLinks(() => sync, 'scrapbook');
  const latest = $derived(
    app.scrapbook.flatMap((e) => e.photos.map((p) => ({ photo: p, title: e.title }))).slice(0, 6),
  );
  let open: (typeof latest)[number] | null = $state(null);
  $effect(() => links.want(latest.map((x) => x.photo.thumbPath)));
  $effect(() => links.want([open?.photo.storagePath]));
</script>

{#if latest.length}
  <section class="glass latest" aria-label={t('book.latest')}>
    {#each latest as x (x.photo.id)}
      <button
        type="button"
        class="thumb"
        aria-label={x.title || t('book.untitled')}
        onclick={() => (open = x)}
      >
        {#if links.urls[x.photo.thumbPath]}<img src={links.urls[x.photo.thumbPath]} alt="" />{/if}
      </button>
    {/each}
  </section>
{/if}

{#if open}
  <div class="shade" role="dialog" aria-modal="true" aria-label={open.title || t('book.untitled')}>
    <button type="button" class="close" onclick={() => (open = null)}>{t('common.close')}</button>
    {#if links.urls[open.photo.storagePath] ?? links.urls[open.photo.thumbPath]}
      <img src={links.urls[open.photo.storagePath] ?? links.urls[open.photo.thumbPath]} alt="" />
    {/if}
    {#if open.title}<p>{open.title}</p>{/if}
  </div>
{/if}

<style>
  .latest {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: calc(3 * var(--P));
  }
  .thumb {
    aspect-ratio: 1;
    min-height: 0;
    padding: 0;
    border: none;
    border-image: none;
    background: var(--rule);
  }
  .thumb img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .shade {
    position: fixed;
    inset: 0;
    z-index: 20;
    display: grid;
    place-items: center;
    align-content: center;
    gap: var(--space-1);
    padding: var(--space-2);
    background: rgba(0, 0, 0, 0.85);
    color: #fff;
  }
  .shade img {
    max-width: 100%;
    max-height: 75dvh;
    object-fit: contain;
  }
  .close {
    justify-self: end;
  }
  p {
    margin: 0;
  }
</style>
