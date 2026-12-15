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

{#if demo}<p class="demo tp-demo small glass" role="status">{t('app.demoMode')}</p>{/if}

{#if app.status === 'loading'}
  <p class="center muted glass" aria-busy="true">{t('common.loading')}</p>
{:else if app.status === 'signedOut'}
  <div class="screen"><AuthScreen {sync} /></div>
{:else if app.status === 'unavailable'}
  <div class="screen">
    <Card>
      <div class="stack" role="alert">
        {#if app.error?.code === 'paused'}
          <h2>{t('status.paused.title')}</h2>
          <p class="muted">{t('status.paused')}</p>
        {:else}
          <h2>{t('status.unavailable.title')}</h2>
          <p class="muted">{t('status.unavailable.body')}</p>
        {/if}
        <button type="button" onclick={() => sync.refreshAll()}>{t('common.retry')}</button>
      </div>
    </Card>
  </div>
{:else if !app.me || !paired}
  <div class="gate">
    {#if !app.me}
      <div class="screen narrow">
        <Card speaker={t('app.name')}>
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
    <footer class="row small glass">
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
  </div>
{:else}
  {#if app.error?.code === 'paused'}
    <p class="notice banner" role="status">{t('status.paused')}</p>
  {:else if app.offline}<p class="notice banner" role="status">{t('status.offline')}</p>{/if}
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
    padding-top: max(var(--space-3), var(--demo-bottom, 0px));
  }
  /* In demo mode the badge gets its own band under the top strip; pages start below it
     (apps add --demo-h to their sheets' top), so it never covers a header at any width. */
  :global(html:has(.tp-demo)) {
    --demo-h: calc(34 * var(--P));
    --demo-bottom: calc(76 * var(--P));
  }
  .narrow :global(.card) {
    width: min(calc(420 * var(--P)), 100%);
  }
  .center {
    width: fit-content;
    margin: 40vh auto 0;
  }
  .demo {
    position: fixed;
    z-index: 5;
    top: calc(36 * var(--P) + env(safe-area-inset-top));
    right: var(--space-1);
    margin: 0;
    white-space: nowrap;
    pointer-events: none;
  }
  /* Setup screens with the sign-out footer: together exactly one screen tall, no page scroll. */
  .gate {
    min-height: 100vh;
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
  }
  .gate .screen {
    flex: 1;
    min-height: 0;
  }
  footer {
    justify-content: center;
    gap: var(--space-2);
    width: fit-content;
    max-width: calc(100% - 2 * var(--space-2));
    margin: 0 auto var(--space-2);
  }
  .banner {
    margin: var(--space-2);
  }
</style>
