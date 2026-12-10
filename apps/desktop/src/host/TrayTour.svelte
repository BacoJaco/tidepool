<script lang="ts">
  import { t } from '@tidepool/core';
  import Card from '@tidepool/ui/components/Card.svelte';

  let { onDone }: { onDone: () => void } = $props();
</script>

<div class="screen">
  <Card speaker={t('app.name')}>
    <div class="stack">
      <h1>{t('tour.title')}</h1>
      <ul class="stack">
        <li>{t('tour.right')}</li>
        <li>{t('tour.left')}</li>
        <li>{t('tour.close')}</li>
        <li>{t('tour.autostart')}</li>
      </ul>
      <button class="primary" type="button" onclick={onDone}>{t('tour.done')}</button>
    </div>
  </Card>
</div>

<style>
  .screen {
    min-height: 100vh;
    width: min(calc(400 * var(--P)), 100%);
    margin: 0 auto;
    display: grid;
    place-items: center;
    padding: var(--space-3);
  }
  ul {
    margin: 0;
    padding-left: 1.2em;
  }
</style>
