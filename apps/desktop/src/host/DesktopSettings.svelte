<script lang="ts">
  import { disable, enable, isEnabled } from '@tauri-apps/plugin-autostart';
  import { t, type SyncState } from '@tidepool/core';
  import Card from '@tidepool/ui/components/Card.svelte';
  import { onMount } from 'svelte';
  import { diagnosticsText, recentErrors } from './diagnostics.ts';
  import type { Updates } from './updates.ts';

  let { app, updates }: { app: SyncState; updates: Updates | null } = $props();

  let autostart: boolean | null = $state(null);
  let busy = $state(false);
  let copied = $state(false);
  let error = $state('');

  onMount(async () => {
    try {
      autostart = await isEnabled();
    } catch {
      autostart = null;
    }
  });

  async function toggle() {
    busy = true;
    error = '';
    try {
      if (autostart) await disable();
      else await enable();
      autostart = await isEnabled();
    } catch {
      error = t('settings.actionFailed');
    }
    busy = false;
  }

  async function copy() {
    const text = diagnosticsText({
      version: __APP_VERSION__,
      userAgent: navigator.userAgent,
      state: app,
      errors: recentErrors(),
    });
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
      setTimeout(() => (copied = false), 2000);
    } catch {
      error = t('settings.actionFailed');
    }
  }
</script>

<Card>
  <section class="stack" aria-labelledby="desktop-h">
    <h2 id="desktop-h">{t('settings.desktop')}</h2>
    {#if autostart !== null}
      <div class="row">
        <div class="text">
          <p id="autostart-label">{t('settings.autostart')}</p>
          <p class="muted small" id="autostart-hint">{t('settings.autostartHint')}</p>
        </div>
        <button
          class:primary={autostart}
          role="switch"
          aria-checked={autostart}
          aria-labelledby="autostart-label"
          aria-describedby="autostart-hint"
          disabled={busy}
          onclick={toggle}
        >
          {autostart ? t('settings.on') : t('settings.off')}
        </button>
      </div>
    {/if}
    {#if updates && $updates}
      <div class="row">
        <div class="text">
          <p>{t('settings.updates')}</p>
          <p class="muted small" id="update-hint" role="status">
            {$updates.failed === 'check'
              ? t('settings.updateFailed')
              : $updates.version
                ? t('update.ready', { version: $updates.version })
                : $updates.status === 'current'
                  ? t('settings.updateCurrent')
                  : t('settings.updateHint')}
          </p>
        </div>
        {#if !$updates.version}
          <button
            aria-describedby="update-hint"
            disabled={$updates.status === 'checking'}
            onclick={() => updates.check()}
          >
            {$updates.status === 'checking'
              ? t('settings.updateChecking')
              : t('settings.updateCheck')}
          </button>
        {/if}
      </div>
    {/if}
    <div class="row">
      <p class="muted small text" id="diag-hint">{t('settings.diagnosticsHint')}</p>
      <button aria-describedby="diag-hint" onclick={copy}>
        {copied ? t('settings.diagnosticsCopied') : t('settings.diagnostics')}
      </button>
    </div>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>
</Card>

<style>
  .row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .text {
    flex: 1;
  }
  .text p,
  p.text {
    margin: 0;
  }
  button {
    min-width: calc(60 * var(--P));
  }
</style>
