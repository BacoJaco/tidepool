<script lang="ts">
  import { listTimezones, t, type SyncService, type SyncState } from '@tidepool/core';

  let { sync, app }: { sync: SyncService; app: SyncState } = $props();

  let busy = $state(false);
  let error = $state('');

  let leaveOpen = $state(false);
  let keepShared = $state(false);

  let deleteOpen = $state(false);
  let deleteText = $state('');

  async function act(p: Promise<{ ok: boolean; error?: { message: string } }>) {
    busy = true;
    error = '';
    const res = await p;
    busy = false;
    if (!res.ok) error = res.error?.message ?? t('error.server');
    return res.ok;
  }

  const zones = listTimezones();
  let tz = $state('');
  let tzSaved = $state('');
  // Follow the space's value until you pick something else.
  $effect(() => {
    if (app.space) tz = app.space.homeTimezone;
  });

  async function saveTz() {
    tzSaved = '';
    if (await act(sync.setHomeTimezone(tz))) tzSaved = t('settings.homeTzSaved', { tz });
  }

  async function leave() {
    if (await act(sync.leaveSpace(keepShared))) leaveOpen = false;
  }
</script>

<section class="stack" aria-labelledby="account-h">
  <h2 id="account-h">{t('settings.account')}</h2>
  {#if app.session}
    <p class="muted small">{t('settings.signedInAs', { email: app.session.email })}</p>
  {/if}
  <div class="row">
    <button type="button" onclick={() => act(sync.signOut('local'))} disabled={busy}>
      {t('settings.signOut')}
    </button>
    <button type="button" onclick={() => act(sync.signOut('global'))} disabled={busy}>
      {t('settings.signOutAll')}
    </button>
  </div>
</section>

{#if app.space?.status === 'active'}
  <section class="stack" aria-labelledby="home-tz-h">
    <h2 id="home-tz-h">{t('settings.homeTz')}</h2>
    <p class="muted small">{t('settings.homeTzHint')}</p>
    <div class="row">
      <select bind:value={tz} aria-labelledby="home-tz-h" disabled={busy}>
        {#each zones as z (z)}<option value={z}>{z.replaceAll('_', ' ')}</option>{/each}
      </select>
      <button type="button" onclick={saveTz} disabled={busy || tz === app.space.homeTimezone}>
        {t('common.save')}
      </button>
    </div>
    {#if tzSaved}<p class="small" role="status">{tzSaved}</p>{/if}
  </section>
{/if}

{#if app.space}
  <section class="stack" aria-labelledby="space-h">
    <h2 id="space-h">{t('settings.leave.title')}</h2>
    <p class="muted small">{t('settings.leave.body')}</p>
    {#if leaveOpen}
      <label class="row small">
        <input type="checkbox" bind:checked={keepShared} />
        {t('settings.leave.keep')}
      </label>
      <div class="row">
        <button type="button" class="danger" onclick={leave} disabled={busy}>
          {t('settings.leave.confirm')}
        </button>
        <button type="button" onclick={() => (leaveOpen = false)}>{t('common.cancel')}</button>
      </div>
    {:else}
      <div>
        <button type="button" onclick={() => (leaveOpen = true)}>
          {t('settings.leave.button')}
        </button>
      </div>
    {/if}
  </section>
{/if}

<section class="stack" aria-labelledby="delete-h">
  <h2 id="delete-h">{t('settings.delete.title')}</h2>
  <p class="muted small">{t('settings.delete.body')}</p>
  {#if deleteOpen}
    <label class="field">
      {t('settings.delete.typePrompt')}
      <input autocomplete="off" spellcheck="false" bind:value={deleteText} />
    </label>
    <div class="row">
      <button
        type="button"
        class="danger"
        disabled={busy || deleteText !== 'DELETE'}
        onclick={() => act(sync.deleteAccount())}
      >
        {t('settings.delete.confirm')}
      </button>
      <button type="button" onclick={() => ((deleteOpen = false), (deleteText = ''))}>
        {t('common.cancel')}
      </button>
    </div>
  {:else}
    <div>
      <button type="button" class="danger" onclick={() => (deleteOpen = true)}>
        {t('settings.delete.button')}
      </button>
    </div>
  {/if}
</section>

{#if error}<p class="error" role="alert">{error}</p>{/if}
