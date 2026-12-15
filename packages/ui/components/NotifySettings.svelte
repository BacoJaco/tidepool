<script lang="ts">
  // Notification choices, stored on the profile so every device follows them: what this
  // computer (toasts, chime, tray) or phone (push) does per event, the daily reminder, quiet
  // hours and pausing.
  import {
    DEFAULT_NOTIFY,
    DEFAULT_QUIET,
    isPaused,
    pauseUntil,
    t,
    type MessageKey,
    type NotifyPrefs,
    type SyncService,
    type SyncState,
  } from '@tidepool/core';
  import type { Snippet } from 'svelte';
  import { CHIMES, playChime, type ChimeId } from '../sound/chime.ts';

  let {
    sync,
    app,
    channel = 'desktop',
    pushControl,
  }: {
    sync: SyncService;
    app: SyncState;
    channel?: 'desktop' | 'phone';
    /** The phone's on/off control for this device, shown first. */
    pushControl?: Snippet | undefined;
  } = $props();

  const prefs = $derived({ ...DEFAULT_NOTIFY, ...app.me?.notifyPrefs });
  const quiet = $derived(app.me?.quietHours ?? DEFAULT_QUIET);
  const tz = $derived(app.me?.timezone ?? 'UTC');

  let busy = $state(false);
  let error = $state('');
  // Re-check the pause once a minute so it ends on screen too.
  let now = $state(new Date());
  $effect(() => {
    const id = setInterval(() => (now = new Date()), 60_000);
    return () => clearInterval(id);
  });
  const paused = $derived(isPaused(prefs, now));

  async function save(patch: Parameters<SyncService['saveNotify']>[0]) {
    busy = true;
    error = '';
    const res = await sync.saveNotify(patch);
    busy = false;
    if (!res.ok) error = res.error.message;
  }

  function pause(kind: 'hour' | 'tomorrow' | null) {
    now = new Date();
    void save({ prefs: { pausedUntil: pauseUntil(kind, quiet, tz, now) } });
  }

  const pausedText = $derived(
    prefs.pausedUntil
      ? new Intl.DateTimeFormat(undefined, {
          weekday: 'short',
          hour: 'numeric',
          minute: '2-digit',
        }).format(new Date(prefs.pausedUntil))
      : '',
  );

  type Toggle = {
    [K in keyof NotifyPrefs]: NotifyPrefs[K] extends boolean ? K : never;
  }[keyof NotifyPrefs];
  const DESKTOP: readonly { group: MessageKey; keys: readonly Toggle[] }[] = [
    { group: 'notify.hearts', keys: ['heartToast', 'heartSound', 'heartTray'] },
    { group: 'notify.answers', keys: ['answerToast'] },
    { group: 'notify.snaps', keys: ['snapToast'] },
  ];
  const PHONE: readonly { group: MessageKey; keys: readonly Toggle[] }[] = [
    {
      group: 'notify.phone',
      keys: ['heartPush', 'answerPush', 'snapPush', 'memoryPush', 'bucketPush'],
    },
  ];
  const groups = $derived(channel === 'phone' ? PHONE : DESKTOP);
</script>

{#snippet toggle(key: Toggle)}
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
  {@render pushControl?.()}

  {#each groups as g, i (g.group)}
    <p class="group" class:rule={i > 0 || pushControl}>{t(g.group)}</p>
    {#each g.keys as key (key)}{@render toggle(key)}{/each}
    {#if channel === 'desktop' && i === 0 && prefs.heartSound}
      <div class="row wrap" role="radiogroup" aria-label={t('notify.chime')}>
        <p class="text">{t('notify.chime')}</p>
        {#each CHIMES as id (id)}
          <button
            role="radio"
            aria-checked={prefs.chime === id}
            class:primary={prefs.chime === id}
            disabled={busy}
            onclick={() => {
              void playChime(id, prefs.volume);
              if (prefs.chime !== id) void save({ prefs: { chime: id as ChimeId } });
            }}
          >
            {t(`notify.chime.${id}` as MessageKey)}
          </button>
        {/each}
      </div>
      <label class="row">
        <span class="text">{t('notify.volume')}</span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.1"
          value={prefs.volume}
          disabled={busy}
          onchange={(e) => {
            const volume = Number(e.currentTarget.value);
            void playChime(prefs.chime, volume);
            void save({ prefs: { volume } });
          }}
        />
      </label>
    {/if}
  {/each}

  <p class="group rule">{t('notify.nudge')}</p>
  <div class="row">
    <p class="text" id="notify-nudge">{t('notify.nudgeAt')}</p>
    {#if prefs.nudgeAt}
      <input
        type="time"
        value={prefs.nudgeAt}
        disabled={busy}
        aria-labelledby="notify-nudge"
        onchange={(e) => save({ prefs: { nudgeAt: e.currentTarget.value || prefs.nudgeAt } })}
      />
    {/if}
    <button
      class:primary={prefs.nudgeAt !== null}
      role="switch"
      aria-checked={prefs.nudgeAt !== null}
      aria-labelledby="notify-nudge"
      disabled={busy}
      onclick={() => save({ prefs: { nudgeAt: prefs.nudgeAt ? null : '19:00' } })}
    >
      {prefs.nudgeAt ? t('notify.on') : t('notify.off')}
    </button>
  </div>
  <p class="muted small">{t('notify.nudgeHint')}</p>

  <p class="group rule">{t('notify.pause')}</p>
  {#if paused}
    <div class="row">
      <p class="text small" role="status">{t('notify.pausedUntil', { time: pausedText })}</p>
      <button disabled={busy} onclick={() => pause(null)}>{t('notify.resume')}</button>
    </div>
  {:else}
    <div class="row wrap">
      <button disabled={busy} onclick={() => pause('hour')}>{t('notify.pauseHour')}</button>
      <button disabled={busy} onclick={() => pause('tomorrow')}>{t('notify.pauseTomorrow')}</button>
    </div>
  {/if}
  <p class="muted small">{t('notify.pauseHint')}</p>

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
  <p class="muted small">
    {channel === 'phone' ? t('notify.quietHintPhone') : t('notify.quietHint')}
  </p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  .row {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
  .row.wrap {
    flex-wrap: wrap;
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
  input[type='time'] {
    width: auto;
  }
  input[type='range'] {
    width: calc(120 * var(--P));
    min-height: 0;
    border: 0;
    border-image: none;
    accent-color: var(--accent-strong);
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
