<script lang="ts">
  import { t } from '@tidepool/core';
  import Card from '@tidepool/ui/components/Card.svelte';
</script>

<main>
  <Card>
    <h1 class="pixel">{t('app.name')}</h1>
    <p>{t('app.tagline')}</p>
    <p class="muted">{t('scaffold.host')}</p>
  </Card>
</main>

<style>
  main {
    min-height: 100vh;
    display: grid;
    place-items: center;
    padding: var(--space-4);
  }
  h1 {
    margin: 0 0 var(--space-1);
    font-size: var(--fs-40);
    color: var(--accent);
  }
  .muted {
    color: var(--text-muted);
    font-size: var(--fs-14);
  }
</style>
