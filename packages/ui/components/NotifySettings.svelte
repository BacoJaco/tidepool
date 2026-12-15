<script lang="ts">
  // What happens on this computer when a heart arrives, and quiet hours. Stored on the profile.
  import {
    DEFAULT_NOTIFY,
    DEFAULT_QUIET,
    t,
    type MessageKey,
    type NotifyPrefs,
    type SyncService,
    type SyncState,
  } from '@tidepool/core';

  let { sync, app }: { sync: SyncService; app: SyncState } = $props();

  const prefs = $derived({ ...DEFAULT_NOTIFY, ...app.me?.notifyPrefs });
  const quiet = $derived(app.me?.quietHours ?? DEFAULT_QUIET);

  let busy = $state(false);
  let error = $state('');

  async function save(patch: Parameters<SyncService['saveNotify']>[0]) {
    busy = true;
    error = '';
    const res = await sync.saveNotify(patch);
    busy = false;
    if (!res.ok) error = res.error.message;
  }

  const TOGGLES: readonly (keyof NotifyPrefs)[] = ['heartToast', 'heartSound', 'heartTray'];
  const ANSWER_TOGGLES: readonly (keyof NotifyPrefs)[] = ['answerToast'];
  const SNAP_TOGGLES: readonly (keyof NotifyPrefs)[] = ['snapToast'];
</script>

{#snippet toggle(key: keyof NotifyPrefs)}
  <div class="row">
    <p class="text" id="notify-{key}">{t(`notify.${key}` as MessageKey)}</p>
    <button
      class:primary={prefs[key]}
      role="switch"
      aria-checked={prefs[key]}
      aria-labelledby="notify-{key}"
      disabled={busy}
      onclick={() => save({ prefs: { [key]: !prefs[key] } })}
    >
      {prefs[key] ? t('notify.on') : t('notify.off')}
    </button>
  </div>
{/snippet}

<section class="stack" aria-labelledby="notify-h">
  <h2 id="notify-h">{t('settings.notifications')}</h2>
  <p class="group">{t('notify.hearts')}</p>
  {#each TOGGLES as key (key)}{@render toggle(key)}{/each}

  <p class="group rule">{t('notify.answers')}</p>
  {#each ANSWER_TOGGLES as key (key)}{@render toggle(key)}{/each}

  <p class="group rule">{t('notify.snaps')}</p>
  {#each SNAP_TOGGLES as key (key)}{@render toggle(key)}{/each}

  <p class="group rule">{t('notify.quiet')}</p>
  <div class="row times">
    <label class="row small">
      {t('notify.from')}
      <input
        type="time"
        value={quiet.start}
        disabled={busy}
        onchange={(e) => save({ quiet: { ...quiet, start: e.currentTarget.value || quiet.start } })}
      />
    </label>
    <label class="row small">
      {t('notify.to')}
      <input
        type="time"
        value={quiet.end}
        disabled={busy}
        onchange={(e) => save({ quiet: { ...quiet, end: e.currentTarget.value || quiet.end } })}
      />
    </label>
  </div>
  <p class="muted small">{t('notify.quietHint')}</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  .row {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
  .text {
    flex: 1;
    margin: 0;
  }
  .times {
    gap: var(--space-2);
  }
  button {
    min-width: calc(48 * var(--P));
  }
  .group {
    margin: 0;
    font-family: var(--font-small);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
    color: var(--ink-soft);
    text-transform: uppercase;
    letter-spacing: var(--P);
  }
  .group.rule {
    border-top: var(--P) solid var(--rule);
    padding-top: var(--space-2);
  }
</style>
