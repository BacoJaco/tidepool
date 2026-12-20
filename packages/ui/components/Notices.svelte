<script lang="ts">
  // The third-party notices, loaded only when opened (they're large and rarely read).
  import { t } from '@tidepool/core';

  let text = $state('');
  let failed = $state(false);

  async function load(e: Event) {
    if (!(e.currentTarget as HTMLDetailsElement).open || text) return;
    try {
      text = (await import('../../../docs/THIRD_PARTY_NOTICES.md?raw')).default;
    } catch {
      failed = true;
    }
  }
</script>

<details ontoggle={load}>
  <summary>{t('settings.licenses')}</summary>
  {#if failed}
    <p class="error" role="alert">{t('settings.licensesFailed')}</p>
  {:else if text}
    <!-- Focusable so the list can be scrolled with the keyboard. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <pre tabindex="0" aria-label={t('settings.licenses')}>{text}</pre>
  {:else}
    <p class="muted">{t('common.loading')}</p>
  {/if}
</details>

<style>
  summary {
    cursor: pointer;
  }
  pre {
    max-height: 50vh;
    overflow-x: hidden;
    overflow-y: auto;
    margin: var(--space-1) 0 0;
    padding: var(--space-1);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font-family: var(--font-small);
    font-size: var(--fs-small);
    line-height: var(--lh-small);
    background: var(--glass);
  }
</style>
