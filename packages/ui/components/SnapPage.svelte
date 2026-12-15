<script lang="ts">
  // The phone's Snap tab: one photo a day. Shutter → preview → Send. Your partner's photo stays
  // hidden (by the server's storage rules) until you've sent yours.
  import { t, type SyncService, type SyncState } from '@tidepool/core';
  import { PhotoLinks } from '../data/photos.svelte.ts';
  import Card from './Card.svelte';
  import Icon from './Icon.svelte';

  let { sync, app }: { sync: SyncService; app: SyncState } = $props();

  const links = new PhotoLinks(() => sync);
  const today = $derived(app.today);
  const mine = $derived(today?.mySnapshot ?? null);
  const theirs = $derived(today?.partnerSnapshot ?? null);
  const name = $derived(app.partner?.displayName ?? '');

  $effect(() => links.want([mine?.thumbPath, theirs?.thumbPath]));

  let picked: File | null = $state(null);
  let preview = $state('');
  let busy = $state(false);
  let error = $state('');
  let input: HTMLInputElement | undefined = $state();

  function pick(e: Event & { currentTarget: HTMLInputElement }) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    if (preview) URL.revokeObjectURL(preview);
    picked = file;
    preview = URL.createObjectURL(file);
    error = '';
  }

  function retake() {
    if (preview) URL.revokeObjectURL(preview);
    picked = null;
    preview = '';
    input?.click();
  }

  async function send() {
    if (!picked) return;
    busy = true;
    error = '';
    const res = await sync.sendSnapshot(picked);
    busy = false;
    if (!res.ok) {
      error = res.error.message;
      return;
    }
    navigator.vibrate?.(20);
    URL.revokeObjectURL(preview);
    picked = null;
    preview = '';
  }
</script>

<div class="stack page">
  <header class="glass head">
    <Icon name="snap" />
    <h2>{t('snap.title')}</h2>
  </header>

  <Card>
    {#if mine}
      <div class="pair">
        <figure>
          {#if links.urls[mine.thumbPath]}
            <img src={links.urls[mine.thumbPath]} alt={t('snap.you')} />
          {:else}<div class="ph"></div>{/if}
          <figcaption class="small">{t('snap.you')} · {t('snap.sent')}</figcaption>
        </figure>
        <figure class="theirs">
          {#if theirs && links.urls[theirs.thumbPath]}
            <img src={links.urls[theirs.thumbPath]} alt={name} />
          {:else}
            <div class="ph"><Icon name="snap" /></div>
          {/if}
          <figcaption class="small">
            {theirs ? name : t('snap.waiting', { name })}
          </figcaption>
        </figure>
      </div>
    {:else}
      <div class="stack center">
        {#if today?.partnerSnapped}
          <p class="nudge">{t('snap.yourTurn', { name })}</p>
        {/if}
        <input
          bind:this={input}
          class="sr-only"
          id="snap-input"
          type="file"
          accept="image/*"
          capture="environment"
          onchange={pick}
          tabindex="-1"
        />
        {#if preview}
          <img class="preview" src={preview} alt={t('snap.preview')} />
          <div class="row">
            <button type="button" class="primary" onclick={send} disabled={busy}>
              {busy ? t('snap.sending') : t('snap.send')}
            </button>
            <button type="button" onclick={retake} disabled={busy}>{t('snap.retake')}</button>
          </div>
        {:else}
          <button type="button" class="shutter primary" onclick={() => input?.click()}>
            <Icon name="snap" scale={4} />
            <span>{t('snap.shutter')}</span>
          </button>
          <p class="muted small">{t('snap.hint')}</p>
        {/if}
        {#if error}<p class="error small" role="alert">{error}</p>{/if}
      </div>
    {/if}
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
  .center {
    justify-items: center;
    text-align: center;
  }
  .nudge {
    margin: 0;
    color: var(--partner);
  }
  .shutter {
    display: grid;
    justify-items: center;
    gap: var(--space-1);
    padding: var(--space-3) var(--space-4);
  }
  .preview {
    max-width: 100%;
    max-height: 50dvh;
    object-fit: contain;
  }
  .row {
    display: flex;
    gap: var(--space-1);
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-1);
  }
  figure {
    margin: 0;
    display: grid;
    gap: calc(3 * var(--P));
  }
  img,
  .ph {
    width: 100%;
    aspect-ratio: 3 / 4;
    object-fit: cover;
    border: calc(2 * var(--P)) solid var(--accent);
  }
  .preview {
    aspect-ratio: auto;
  }
  .theirs img,
  .theirs .ph {
    border-color: var(--partner);
  }
  .ph {
    display: grid;
    place-items: center;
    color: var(--ink-soft);
    background: var(--rule);
  }
  figcaption {
    color: var(--ink-soft);
  }
</style>
