<script lang="ts">
  // Shown over any page while a new version is waiting.
  import { t } from '@tidepool/core';
  import type { Updates } from './updates.ts';

  let { updates }: { updates: Updates } = $props();
  const installing = $derived($updates.status === 'installing');
</script>

{#if $updates.version}
  <div class="glass update" role="status">
    <p class="small">
      {$updates.failed === 'install'
        ? t('update.installFailed')
        : t('update.ready', { version: $updates.version })}
    </p>
    <button type="button" class="primary" disabled={installing} onclick={() => updates.install()}>
      {installing ? t('update.installing') : t('update.install')}
    </button>
  </div>
{/if}

<style>
  .update {
    position: fixed;
    z-index: 10;
    top: calc(40 * var(--P) + var(--demo-h, 0px));
    right: var(--space-1);
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
  p {
    margin: 0;
  }
</style>
