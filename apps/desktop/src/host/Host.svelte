<script lang="ts">
  import { t } from '@tidepool/core';
  import Onboarding from '@tidepool/ui/components/Onboarding.svelte';
  import PoolScene from '@tidepool/ui/components/PoolScene.svelte';
  import SettingsPage from '@tidepool/ui/components/SettingsPage.svelte';
  import IconNav from '@tidepool/ui/components/IconNav.svelte';
  import Look from '@tidepool/ui/components/Look.svelte';
  import Strip from '@tidepool/ui/components/Strip.svelte';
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

  const home = $derived(route !== '/settings');
  const ready = $derived($sync.status === 'ready' && !!$sync.me && tourDone);
  const go = (r: string) => (location.hash = '#' + r);
</script>

{#snippet desktopSection()}<DesktopSettings app={$sync} />{/snippet}

<Look me={$sync.me} partner={$sync.partner} />

<div class="backdrop">
  <PoolScene me={$sync.me} partner={$sync.partner} decor={!(ready && home)} />
</div>

<div class="layer">
  <Onboarding {sync} app={$sync} demo={fake}>
    {#if !tourDone}
      <TrayTour onDone={finishTour} />
    {:else}
      <h1 class="sr-only">{home ? t('scene.title') : t('nav.settings')}</h1>
      <div class="top">
        <Strip
          me={$sync.me}
          partner={$sync.partner}
          note={$sync.partner ? t('scene.hint') : t('home.comingSoon')}
        />
      </div>
      {#if !home}
        <div class="sheet scroll">
          <SettingsPage
            {sync}
            app={$sync}
            version={__APP_VERSION__}
            extra={isTauri() ? desktopSection : undefined}
            extraLabel={t('settings.desktop')}
          />
        </div>
      {/if}
      <div class="bottom">
        <IconNav
          label={t('nav.label')}
          current={home ? '/home' : '/settings'}
          items={[
            { key: '/home', icon: 'home', label: t('nav.home') },
            { key: '/settings', icon: 'settings', label: t('nav.settings') },
          ]}
          onPick={(k) => go(k === '/settings' && !home ? '/home' : k)}
        />
      </div>
    {/if}
  </Onboarding>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 0;
  }
  .layer {
    position: relative;
    z-index: 1;
    min-height: 100vh;
    pointer-events: none;
  }
  .layer > :global(*) {
    pointer-events: auto;
  }
  .top {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
  }
  .sheet {
    position: fixed;
    top: calc(36 * var(--P));
    bottom: calc(var(--hit) + 14 * var(--P));
    left: 50%;
    transform: translateX(-50%);
    width: min(calc(540 * var(--P)), calc(100% - 2 * var(--space-2)));
    padding: var(--space-1) 0;
    animation: rise 0.24s steps(6) both;
  }
  @keyframes rise {
    from {
      transform: translate(-50%, 48px);
    }
    to {
      transform: translateX(-50%);
    }
  }
  .bottom {
    position: fixed;
    bottom: calc(4 * var(--P));
    left: 50%;
    transform: translateX(-50%);
  }
</style>
