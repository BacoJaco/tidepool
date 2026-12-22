<script lang="ts">
  // Today's snapshots. On the phone: shutter → preview → Send. Your partner's photo stays hidden
  // (by the server's storage rules) until you've sent yours.
  import { t, type Snapshot, type SyncService, type SyncState } from '@tidepool/core';
  import { PhotoLinks } from '../data/photos.svelte.ts';
  import Icon from './Icon.svelte';

  let {
    sync,
    app,
    camera,
    onPhoto,
  }: {
    sync: SyncService;
    app: SyncState;
    /** Phones can take the photo; the desktop only shows it. */
    camera: boolean;
    /** Open a photo at full size. */
    onPhoto: (s: Snapshot) => void;
  } = $props();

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

{#if mine}
  <div class="pair">
    <figure>
      {#if links.urls[mine.thumbPath]}
        <button type="button" class="photo" onclick={() => onPhoto(mine)}>
          <img src={links.urls[mine.thumbPath]} alt={t('snap.you')} />
        </button>
      {:else}<div class="ph"></div>{/if}
      <figcaption class="small">{t('snap.you')} · {t('snap.sent')}</figcaption>
    </figure>
    <figure class="theirs">
      {#if theirs && links.urls[theirs.thumbPath]}
        <button type="button" class="photo" onclick={() => onPhoto(theirs)}>
          <img src={links.urls[theirs.thumbPath]} alt={name} />
        </button>
      {:else}
        <div class="ph"><Icon name="snap" /></div>
      {/if}
      <figcaption class="small">
        {theirs ? name : t('snap.theirTurn', { name })}
      </figcaption>
    </figure>
  </div>
{:else}
  <div class="stack center">
    {#if today?.partnerSnapped}
      <p class="nudge">{t('snap.yourTurn', { name })}</p>
    {/if}
    {#if !camera}
      <p class="muted small">{t('snap.phoneOnly')}</p>
    {:else}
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
    {/if}
  </div>
{/if}

<style>
  .photo {
    display: block;
    width: 100%;
    min-height: 0;
    padding: 0;
    border: 0;
    border-image: none;
    background: none;
  }
  .center p {
    margin: 0;
  }
  .center {
    justify-items: center;
    text-align: center;
  }
  .nudge {
    margin: 0;
    color: var(--partner-strong);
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
