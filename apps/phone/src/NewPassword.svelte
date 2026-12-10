<script lang="ts">
  import { t, type SyncService } from '@tidepool/core';
  import Card from '@tidepool/ui/components/Card.svelte';

  let { sync, onDone }: { sync: SyncService; onDone: () => void } = $props();

  let password = $state('');
  let error = $state('');
  let done = $state(false);
  let busy = $state(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (password.length < 10) return void (error = t('auth.passwordTooShort'));
    busy = true;
    const res = await sync.updatePassword(password);
    busy = false;
    if (res.ok) done = true;
    else error = res.error.message;
  }
</script>

<div class="screen">
  <Card speaker={t('app.name')}>
    {#if done}
      <div class="stack">
        <p role="status">{t('auth.passwordUpdated')}</p>
        <button class="primary" type="button" onclick={onDone}>{t('common.continue')}</button>
      </div>
    {:else}
      <form class="stack" onsubmit={submit}>
        <h1>{t('auth.forgot.title')}</h1>
        <label class="field">
          {t('auth.newPassword')}
          <input
            type="password"
            autocomplete="new-password"
            minlength="10"
            required
            bind:value={password}
          />
          <span class="small muted">{t('auth.passwordHint')}</span>
        </label>
        {#if error}<p class="error" role="alert">{error}</p>{/if}
        <button class="primary" type="submit" disabled={busy}>{t('auth.setPassword')}</button>
      </form>
    {/if}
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
