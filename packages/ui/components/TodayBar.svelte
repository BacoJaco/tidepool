<script lang="ts">
  // The Today button on the beach. A coral dot means there's a question to answer, or something
  // from your partner you haven't looked at.
  import { t, type SyncState } from '@tidepool/core';
  import { isNew, readSeen, todayNews } from '../data/today.ts';
  import Icon from './Icon.svelte';

  let { app, onOpen }: { app: SyncState; onOpen: () => void } = $props();

  // Read when the beach shows; the Today page updates it.
  const seen = readSeen();
  const news = $derived(todayNews(app, new Date()));
  const asked = $derived(!!app.today?.prompt && !app.today.myAnswer && !app.pendingAnswer);
  const dot = $derived(asked || (!!news && isNew(news, seen)));
</script>

{#if app.today}
  <button
    type="button"
    class="glass chip"
    aria-label={t(dot ? 'today.new' : 'today.title')}
    onclick={onOpen}
  >
    <Icon name="today" scale={1} />{t('today.title')}
    {#if dot}
      <svg viewBox="0 0 7 7" shape-rendering="crispEdges" aria-hidden="true">
        <path fill="#3a2630" d="M2 0h3v1h1v1h1v3h-1v1h-1v1h-3v-1h-1v-1h-1v-3h1v-1h1z" />
        <path fill="#ff6f59" d="M2 1h3v1h1v3h-1v1h-3v-1h-1v-3h1z" />
        <path fill="#ffa48f" d="M2 1h3v1h-3z" />
      </svg>
    {/if}
  </button>
{/if}

<style>
  .chip {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: calc(4 * var(--P));
    color: var(--ink);
    white-space: nowrap;
  }
  .chip:hover {
    color: var(--accent-strong);
  }
  svg:last-child {
    position: absolute;
    top: calc(-9 * var(--P));
    right: calc(-9 * var(--P));
    width: calc(14 * var(--P));
    height: calc(14 * var(--P));
  }
</style>
