<script lang="ts">
  // How Tidepool looks for you. Saved on your profile so every device follows it.
  import {
    ACCESSORIES,
    isUnlocked,
    keepsakes,
    t,
    type AccessoryId,
    type MessageKey,
    type SyncService,
    type SyncState,
    type UiMode,
  } from '@tidepool/core';

  let { sync, app }: { sync: SyncService; app: SyncState } = $props();

  let busy = $state(false);
  let error = $state('');
  const ui = $derived(app.me?.theme?.ui ?? 'auto');
  const bubbles = $derived(app.me?.theme?.bubbles !== false);
  const wearing = $derived(app.me?.theme?.accessory ?? null);
  const count = $derived(keepsakes(app));
  const MODES: readonly UiMode[] = ['auto', 'light', 'dark'];
  const wearName = (id: AccessoryId | null) => t(`look.wear.${id ?? 'none'}` as MessageKey);

  async function save(patch: Parameters<SyncService['saveTheme']>[0]) {
    busy = true;
    error = '';
    const res = await sync.saveTheme(patch);
    busy = false;
    if (!res.ok) error = res.error.message;
  }
</script>

<section class="stack" aria-labelledby="look-h">
  <!-- The tab above already says "Look"; keep the name for screen readers only. -->
  <h2 id="look-h" class="sr-only">{t('settings.look')}</h2>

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

  <div class="line">
    <div class="text">
      <p id="bubbles-label">{t('look.bubbles')}</p>
      <p class="muted small" id="bubbles-hint">{t('look.bubblesHint')}</p>
    </div>
    <button
      role="switch"
      aria-checked={bubbles}
      aria-labelledby="bubbles-label"
      aria-describedby="bubbles-hint"
      class:primary={bubbles}
      disabled={busy}
      onclick={() => save({ bubbles: !bubbles })}
    >
      {bubbles ? t('look.on') : t('look.off')}
    </button>
  </div>

  <p class="group" id="look-wear">{t('look.wear')}</p>
  <div class="row" role="radiogroup" aria-labelledby="look-wear" aria-describedby="wear-hint">
    <button
      role="radio"
      aria-checked={wearing === null}
      class:primary={wearing === null}
      disabled={busy}
      onclick={() => save({ accessory: null })}
    >
      {wearName(null)}
    </button>
    {#each ACCESSORIES as a (a.id)}
      {@const open = isUnlocked(a.id, count)}
      <button
        role="radio"
        aria-checked={wearing === a.id}
        class:primary={wearing === a.id}
        aria-disabled={!open}
        aria-label={open ? undefined : t('look.locked', { name: wearName(a.id), count: a.at })}
        title={open ? undefined : t('look.locked', { name: wearName(a.id), count: a.at })}
        disabled={busy}
        class:locked={!open}
        onclick={() => open && save({ accessory: a.id })}
      >
        {wearName(a.id)}{#if !open}<span class="need" aria-hidden="true">{a.at}</span>{/if}
      </button>
    {/each}
  </div>
  <p class="muted small" id="wear-hint">{t('look.keepsakes', { count })}</p>

  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1);
  }
  /* Like the other switch rows: the switch sits level with its label, not the hint. */
  .line {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
  }
  .line button {
    flex: none;
    min-width: calc(48 * var(--P));
  }
  .text {
    flex: 1;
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
  .locked {
    opacity: 0.6;
    cursor: not-allowed;
  }
  .need {
    margin-left: var(--space-1);
    font-family: var(--font-small);
    font-size: var(--fs-small);
  }
</style>
