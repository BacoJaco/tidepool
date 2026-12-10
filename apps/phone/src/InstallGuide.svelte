<script lang="ts">
  import { t } from '@tidepool/core';
  import Card from '@tidepool/ui/components/Card.svelte';

  let { onDone }: { onDone: () => void } = $props();

  const ua = navigator.userAgent;
  const platform = /iPhone|iPad|iPod/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : 'other';
</script>

<div class="screen">
  <Card speaker={t('app.name')}>
    <div class="stack">
      <h1>{t('install.title')}</h1>
      <p>
        {platform === 'ios'
          ? t('install.ios')
          : platform === 'android'
            ? t('install.android')
            : t('install.other')}
      </p>
      <button class="primary" type="button" onclick={onDone}>{t('install.done')}</button>
    </div>
  </Card>
</div>

<style>
  .screen {
    min-height: 100dvh;
    display: grid;
    place-items: center;
    padding: var(--space-3) var(--space-2);
  }
</style>
