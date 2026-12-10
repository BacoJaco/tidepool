<script lang="ts">
  import { t } from '@tidepool/core';
  import Onboarding from '@tidepool/ui/components/Onboarding.svelte';
  import PoolScene from '@tidepool/ui/components/PoolScene.svelte';
  import SettingsPage from '@tidepool/ui/components/SettingsPage.svelte';
  import { themeForAvatar } from '@tidepool/ui/tokens';
  import { onMount } from 'svelte';
  import { isTauri } from '../platform/secure-store.ts';
  import { backend } from './backend.ts';
  import DesktopSettings from './DesktopSettings.svelte';
  import { noteState } from './diagnostics.ts';
  import { enableAutostartOnce } from './autostart.ts';
  import { startShell } from './shell.ts';
  import TrayTour from './TrayTour.svelte';

  const { sync, fake } = backend;
  const TOUR_KEY = 'tidepool.tourDone';

  const readTour = () => {
    try {
      return localStorage.getItem(TOUR_KEY) === '1';
    } catch {
      return false;
    }
  };

  let route = $state(location.hash.slice(1) || '/home');
  let tourDone = $state(readTour());

  function finishTour() {
    tourDone = true;
    try {
      localStorage.setItem(TOUR_KEY, '1');
    } catch {
      /* preference only */
    }
  }

  onMount(() => {
    const onHash = () => (route = location.hash.slice(1) || '/home');
    const onResume = () => void sync.resume();
    window.addEventListener('hashchange', onHash);
    window.addEventListener('focus', onResume);
    window.addEventListener('online', onResume);
    void sync.start();
    const offNotes = sync.subscribe((s) => noteState(s));
    let stopShell: (() => void) | null = null;
    let unmounted = false;
    if (isTauri()) {
      void startShell(sync).then((stop) => (unmounted ? stop() : (stopShell = stop)));
      void enableAutostartOnce();
    }
    return () => {
      unmounted = true;
      stopShell?.();
      offNotes();
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('focus', onResume);
      window.removeEventListener('online', onResume);
    };
  });

  $effect(() => {
    document.body.dataset.theme = themeForAvatar($sync.me?.avatarId);
  });
</script>

<Onboarding {sync} app={$sync} demo={fake}>
  {#if !tourDone}
    <TrayTour onDone={finishTour} />
  {:else}
    <div class="shell">
      <nav aria-label="Main">
        <span class="pixel brand">{t('app.name')}</span>
        <a href="#/home" aria-current={route === '/home' ? 'page' : undefined}>{t('nav.home')}</a>
        <a href="#/settings" aria-current={route === '/settings' ? 'page' : undefined}>
          {t('nav.settings')}
        </a>
      </nav>
      <main>
        {#if route === '/settings'}
          <SettingsPage {sync} app={$sync} version={__APP_VERSION__}>
            {#snippet extra()}
              {#if isTauri()}<DesktopSettings app={$sync} />{/if}
            {/snippet}
          </SettingsPage>
        {:else}
          <div class="home">
            <h1 class="sr-only">{t('scene.title')}</h1>
            <div class="pool"><PoolScene me={$sync.me} partner={$sync.partner} /></div>
            <p class="muted small">
              {#if $sync.partner}{t('home.paired', { name: $sync.partner.displayName })}
                {t('scene.hint')}{:else}{t('home.comingSoon')}{/if}
            </p>
          </div>
        {/if}
      </main>
    </div>
  {/if}
</Onboarding>

<style>
  .shell {
    display: grid;
    grid-template-columns: 200px 1fr;
    min-height: 100vh;
  }
  nav {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-3) var(--space-2);
    background: var(--surface-1);
    border-right: 1px solid color-mix(in srgb, var(--metal) 20%, transparent);
  }
  nav a {
    color: var(--text-muted);
    text-decoration: none;
    padding: 8px 12px;
    border-radius: var(--radius-sm);
  }
  nav a[aria-current='page'] {
    background: var(--surface-2);
    color: var(--accent);
  }
  .brand {
    color: var(--accent);
    font-size: var(--fs-20);
    margin-bottom: var(--space-2);
  }
  main {
    padding: var(--space-4);
    overflow: auto;
  }
  .home {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    height: calc(100vh - 2 * var(--space-4));
    min-height: 320px;
  }
  .pool {
    flex: 1;
    min-height: 0;
  }
  .home p {
    margin: 0;
  }
</style>
