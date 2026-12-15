<script lang="ts">
  // A quick bucket-list idea: a title and which list it goes on. Works offline (it waits in the
  // outbox and shows as "Will add when online").
  import {
    BUCKET_CATEGORIES,
    MAX_BUCKET_TITLE,
    t,
    type BucketCategory,
    type MessageKey,
    type SyncService,
  } from '@tidepool/core';
  import CharCount from './CharCount.svelte';

  let { sync }: { sync: SyncService } = $props();
  const uid = $props.id();

  let title = $state('');
  let note = $state('');
  let category: BucketCategory = $state('someday');
  let busy = $state(false);
  let message = $state('');
  let error = $state('');

  async function save(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = message = '';
    const res = await sync.addBucketItem({ title, note, category });
    busy = false;
    if (!res.ok) {
      error = res.error.message;
      return;
    }
    message = res.value.pending ? t('bucket.pending') : t('bucket.added');
    title = note = '';
  }
</script>

<form class="stack" onsubmit={save}>
  <h3 class="group">{t('bucket.title')}</h3>
  <label class="field" for="{uid}-title">{t('book.form.title')}</label>
  <input
    id="{uid}-title"
    bind:value={title}
    maxlength={MAX_BUCKET_TITLE}
    placeholder={t('bucket.addHint')}
    required
  />
  <CharCount value={title} max={MAX_BUCKET_TITLE} />
  <label class="field" for="{uid}-note">{t('bucket.note')} ({t('common.optional')})</label>
  <textarea id="{uid}-note" bind:value={note} rows="2" maxlength="2000"></textarea>
  <fieldset class="lists">
    <legend class="small">{t('bucket.list')}</legend>
    {#each BUCKET_CATEGORIES as c (c)}
      <label class="small">
        <input type="radio" name="{uid}-cat" value={c} bind:group={category} />
        {t(`bucket.cat.${c}` as MessageKey)}
      </label>
    {/each}
  </fieldset>
  <button type="submit" class="primary" disabled={busy || !title.trim()}>{t('bucket.add')}</button>
  {#if message}<p class="small" role="status">{message}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</form>

<style>
  .lists {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: calc(3 * var(--P));
    margin: 0;
    padding: 0;
    border: 0;
  }
  .lists label {
    display: flex;
    align-items: center;
    gap: calc(3 * var(--P));
  }
  p {
    margin: 0;
  }
</style>
