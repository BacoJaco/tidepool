<script lang="ts">
  // Every daily snapshot, side by side by day (you | your partner), newest first. Clicking one
  // opens it full size: ←/→ to move, Esc to close, and "Save to PC".
  import { t, type Snapshot, type SyncService, type SyncState } from '@tidepool/core';
  import { downloadPhoto, PhotoLinks } from '../data/photos.svelte.ts';
  import Card from './Card.svelte';
  import Icon from './Icon.svelte';

  let { sync, app }: { sync: SyncService; app: SyncState } = $props();

  const links = new PhotoLinks(() => sync);
  const me = $derived(app.session?.userId ?? '');
  const name = $derived(app.partner?.displayName ?? '');

  /** One row per day that has any photo you can see. */
  const days = $derived.by(() => {
    type Row = { day: string; mine: Snapshot | null; theirs: Snapshot | null };
    const byDay: Record<string, Row> = {};
    for (const s of app.snapshots) {
      const row = (byDay[s.day] ??= { day: s.day, mine: null, theirs: null });
      if (s.createdBy === me) row.mine = s;
      else row.theirs = s;
    }
    return Object.values(byDay).sort((a, b) => b.day.localeCompare(a.day));
  });

  /** Photos in viewing order, for ←/→ in the lightbox. */
  const order = $derived(days.flatMap((d) => [d.mine, d.theirs].filter((s) => s !== null)));

  $effect(() => links.want(app.snapshots.map((s) => s.thumbPath)));

  let open: Snapshot | null = $state(null);
  let saveError = $state('');
  $effect(() => {
    if (open) links.want([open.storagePath]);
  });

  const dayText = (day: string) =>
    new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${day}T12:00:00Z`));
  const whose = (s: Snapshot) => (s.createdBy === me ? t('snap.you') : name);
  const alt = (s: Snapshot) =>
    s.createdBy === me
      ? t('snap.yourPhoto', { day: dayText(s.day) })
      : t('snap.photoOf', { name, day: dayText(s.day) });

  function step(by: number) {
    if (!open) return;
    const i = order.findIndex((s) => s.id === open?.id);
    const next = order[i + by];
    if (next) open = next;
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
    const ok = url && (await downloadPhoto(url, `tidepool-${open.day}-${whose(open)}.jpg`));
    if (!ok) saveError = t('swaps.saveFailed');
  }
</script>

<svelte:window onkeydown={onKey} />

{#snippet cell(s: Snapshot | null, theirs: boolean, hidden: boolean)}
  {#if s}
    <button type="button" class="thumb" class:theirs onclick={() => (open = s)}>
      {#if links.urls[s.thumbPath]}
        <img src={links.urls[s.thumbPath]} alt={alt(s)} loading="lazy" />
      {:else}
        <span class="ph"></span>
      {/if}
    </button>
  {:else}
    <span class="ph empty small muted">{hidden ? t('swaps.hidden') : t('swaps.missing')}</span>
  {/if}
{/snippet}

<div class="stack page">
  <header class="glass head">
    <Icon name="snap" />
    <h2>{t('swaps.title')}</h2>
  </header>

  <Card>
    {#if days.length === 0}
      <p class="muted small">{t('swaps.none')}</p>
      <p class="muted small">{t('snap.phoneOnly')}</p>
    {:else}
      <div class="grid">
        <span></span>
        <span class="col small">{t('snap.you')}</span>
        <span class="col small theirs-c">{name}</span>
        {#each days as d (d.day)}
          <span class="day small muted">{dayText(d.day)}</span>
          {@render cell(d.mine, false, false)}
          {@render cell(d.theirs, true, d.mine === null)}
        {/each}
      </div>
    {/if}
  </Card>
</div>

{#if open}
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
      {#if links.urls[open.storagePath]}
        <img src={links.urls[open.storagePath]} alt={alt(open)} />
      {:else if links.urls[open.thumbPath]}
        <img src={links.urls[open.thumbPath]} alt={alt(open)} />
      {/if}
      <figcaption class="glass small">
        <span>{alt(open)}</span>
        <button type="button" onclick={() => step(-1)} aria-label={t('swaps.prev')}>←</button>
        <button type="button" onclick={() => step(1)} aria-label={t('swaps.next')}>→</button>
        <button type="button" onclick={save}>{t('swaps.save')}</button>
        <button type="button" onclick={() => (open = null)} aria-label={t('swaps.close')}>
          <Icon name="close" scale={1} />
        </button>
        {#if saveError}<span class="error" role="alert">{saveError}</span>{/if}
      </figcaption>
    </figure>
  </div>
{/if}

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
  .grid {
    display: grid;
    grid-template-columns: auto repeat(2, minmax(0, calc(96 * var(--P))));
    justify-content: center;
    gap: var(--space-1);
    align-items: center;
  }
  .col {
    color: var(--accent-strong);
  }
  .theirs-c {
    color: var(--partner);
  }
  .thumb {
    padding: 0;
    min-height: 0;
    border: none;
    border-image: none;
    background: none;
  }
  .thumb img,
  .ph {
    display: block;
    width: 100%;
    aspect-ratio: 3 / 4;
    object-fit: cover;
    border: calc(2 * var(--P)) solid var(--accent);
  }
  .thumb.theirs img {
    border-color: var(--partner);
  }
  .ph {
    background: var(--rule);
    box-sizing: border-box;
  }
  .empty {
    display: grid;
    place-items: center;
    text-align: center;
    padding: var(--space-1);
    border-style: dashed;
    border-color: var(--rule);
  }
  .lightbox {
    position: fixed;
    inset: 0;
    z-index: 10;
    display: grid;
    place-items: center;
    background: rgba(0, 0, 0, 0.8);
  }
  .lightbox figure {
    margin: 0;
    display: grid;
    justify-items: center;
    gap: var(--space-1);
    max-width: 94vw;
  }
  .lightbox img {
    max-width: 94vw;
    max-height: 80vh;
    object-fit: contain;
  }
  figcaption {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1);
  }
</style>
