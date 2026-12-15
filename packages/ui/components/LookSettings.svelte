<script lang="ts">
  // How Tidepool looks for you. Saved on your profile so every device follows it.
  import {
    t,
    type MessageKey,
    type SyncService,
    type SyncState,
    type UiMode,
  } from '@tidepool/core';

  let { sync, app }: { sync: SyncService; app: SyncState } = $props();

  let busy = $state(false);
  let error = $state('');
  const ui = $derived(app.me?.theme?.ui ?? 'auto');
  const MODES: readonly UiMode[] = ['auto', 'light', 'dark'];

  async function save(patch: Parameters<SyncService['saveTheme']>[0]) {
    busy = true;
    error = '';
    const res = await sync.saveTheme(patch);
    busy = false;
    if (!res.ok) error = res.error.message;
  }
</script>

<section class="stack" aria-labelledby="look-h">
  <h2 id="look-h">{t('settings.look')}</h2>
  <p class="group" id="look-ui">{t('look.ui')}</p>
  <div class="row" role="radiogroup" aria-labelledby="look-ui">
    {#each MODES as m (m)}
      <button
        role="radio"
        aria-checked={ui === m}
        class:primary={ui === m}
        disabled={busy}
        onclick={() => save({ ui: m })}
      >
        {t(`look.ui.${m}` as MessageKey)}
      </button>
    {/each}
  </div>
  <p class="muted small">{t('look.uiHint')}</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  p {
    margin: 0;
  }
  .group {
    font-family: var(--font-small);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
    color: var(--ink-soft);
    text-transform: uppercase;
    letter-spacing: var(--P);
  }
</style>
