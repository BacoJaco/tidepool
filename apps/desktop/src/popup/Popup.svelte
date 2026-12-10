<script lang="ts">
  import { t } from '@tidepool/core';
</script>

<main>
  <p class="pixel">{t('app.name')}</p>
  <p>{t('app.tagline')}</p>
</main>

<style>
  main {
    padding: var(--space-2);
  }
</style>
