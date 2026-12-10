<script lang="ts">
  // Shared gate: decides which screen a person needs right now, based on sync app.
  // Apps pass `children` for the signed-in, paired experience and `finish` for their own last
  // onboarding step (desktop tray tour, phone install guide).
  import { t, type SyncService, type SyncState } from '@tidepool/core';
  import type { Snippet } from 'svelte';
  import AuthScreen from './AuthScreen.svelte';
  import Card from './Card.svelte';
  import PairScreen from './PairScreen.svelte';
  import ProfileForm from './ProfileForm.svelte';

  let {
    sync,
    app,
    demo = false,
    children,
  }: { sync: SyncService; app: SyncState; demo?: boolean; children: Snippet } = $props();

  const paired = $derived(
    (app.space?.memberIds.length ?? 0) >= 2 || app.space?.status === 'dissolved',
  );
</script>

{#if demo}<p class="demo small" role="status">{t('app.demoMode')}</p>{/if}

{#if app.status === 'loading'}
  <p class="center muted" aria-busy="true">{t('common.loading')}</p>
{:else if app.status === 'signedOut'}
  <div class="screen"><AuthScreen {sync} /></div>
{:else if app.status === 'unavailable'}
  <div class="screen">
    <Card>
      <div class="stack" role="alert">
        <h2>{t('status.unavailable.title')}</h2>
        <p class="muted">{t('status.unavailable.body')}</p>
        <button type="button" onclick={() => sync.refreshAll()}>{t('common.retry')}</button>
      </div>
    </Card>
  </div>
{:else if !app.me || !paired}
  {#if !app.me}
    <div class="screen narrow">
      <Card>
        <div class="stack">
          <h1>{t('profile.title')}</h1>
          <p class="muted small">{t('profile.subtitle')}</p>
          <ProfileForm {sync} submitLabel={t('common.continue')} />
        </div>
      </Card>
    </div>
  {:else}
    <div class="screen"><PairScreen {sync} space={app.space} /></div>
  {/if}
  <footer class="row small">
    {#if app.session}<span class="muted">
        {t('settings.signedInAs', { email: app.session.email })}
      </span>{/if}
    {#if app.space}
      <button type="button" class="link" onclick={() => sync.leaveSpace(false)}>
        {t('pair.cancel')}
      </button>
    {/if}
    <button type="button" class="link" onclick={() => sync.signOut('local')}>
      {t('settings.signOut')}
    </button>
  </footer>
{:else}
  {#if app.offline}<p class="notice banner" role="status">{t('status.offline')}</p>{/if}
  {#if app.space?.status === 'dissolved'}
    <p class="notice banner" role="status">{t('status.dissolved')}</p>
  {/if}
  {@render children()}
{/if}

<style>
  .screen {
    min-height: 100vh;
    min-height: 100dvh;
    display: grid;
    place-items: center;
    padding: var(--space-3) var(--space-2);
  }
  .narrow :global(.card) {
    width: min(520px, 100%);
  }
  .center {
    text-align: center;
    padding: var(--space-4);
  }
  .demo {
    margin: 0;
    padding: 6px var(--space-2);
    text-align: center;
    background: var(--surface-2);
    color: var(--text-muted);
  }
  footer {
    justify-content: center;
    gap: var(--space-2);
    padding: 0 var(--space-2) var(--space-3);
    margin-top: calc(-1 * var(--space-4));
  }
  .banner {
    margin: var(--space-2);
  }
</style>
