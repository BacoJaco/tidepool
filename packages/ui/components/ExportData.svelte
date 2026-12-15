<script lang="ts">
  // "Download my data" (§14.3): everything you can see, as JSON, plus the original photos.
  import { t, type SyncService } from '@tidepool/core';
  import { browserSave, type SaveFile } from '../data/save-file.ts';

  let { sync, saveFile = browserSave }: { sync: SyncService; saveFile?: SaveFile } = $props();

  let busy = $state(false);
  let status = $state('');
  let error = $state('');

  async function run() {
    busy = true;
    error = '';
    status = t('export.gathering');
    const res = await sync.exportData(({ done, total }) => {
      if (total) status = t('export.photos', { done, total });
    });
    if (!res.ok) {
      busy = false;
      status = '';
      error = res.error.message;
      return;
    }
    status = t('export.saving');
    try {
      status = (await saveFile(res.value.name, res.value.blob)) ? t('export.done') : '';
    } catch {
      status = '';
      error = t('export.saveFailed');
    }
    busy = false;
  }
</script>

<section class="stack" aria-labelledby="export-h">
  <h2 id="export-h">{t('export.title')}</h2>
  <p class="muted small">{t('export.hint')}</p>
  <div>
    <button type="button" onclick={run} disabled={busy} aria-busy={busy}>
      {t('export.button')}
    </button>
  </div>
  <p class="small" role="status">{status}</p>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  p {
    margin: 0;
  }
  p[role='status']:empty {
    display: none;
  }
</style>
