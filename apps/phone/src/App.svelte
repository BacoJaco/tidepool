<script lang="ts">
  import { t, type MessageKey } from '@tidepool/core';
  import Onboarding from '@tidepool/ui/components/Onboarding.svelte';
  import PoolScene from '@tidepool/ui/components/PoolScene.svelte';
  import SettingsPage from '@tidepool/ui/components/SettingsPage.svelte';
  import Icon from '@tidepool/ui/components/Icon.svelte';
  import IconNav from '@tidepool/ui/components/IconNav.svelte';
  import Look from '@tidepool/ui/components/Look.svelte';
  import Strip from '@tidepool/ui/components/Strip.svelte';
  import type { IconName } from '@tidepool/ui/look/icons.ts';
  import { onMount } from 'svelte';
  import { backend } from './backend.ts';
  import InstallGuide from './InstallGuide.svelte';
  import NewPassword from './NewPassword.svelte';

  const { sync, fake } = backend;
  const INSTALL_KEY = 'tidepool.installSeen';

  const tabs = ['snap', 'heart', 'question', 'add', 'glance', 'settings'] as const;
  type Tab = (typeof tabs)[number];
  let active: Tab = $state('glance');

  const standalone = matchMedia('(display-mode: standalone)').matches;
  const read = (k: string) => {
    try {
      return localStorage.getItem(k) === '1';
    } catch {
      return false;
    }
  };
  let installSeen = $state(standalone || read(INSTALL_KEY));
  let resetting = $state(location.pathname === '/reset');

  function finishInstall() {
    installSeen = true;
    try {
      localStorage.setItem(INSTALL_KEY, '1');
    } catch {
      /* preference only */
    }
  }

  function finishReset() {
    resetting = false;
    history.replaceState(null, '', '/');
  }

  onMount(() => {
    const onResume = () => {
      if (document.visibilityState === 'visible') void sync.resume();
    };
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('online', onResume);
    void sync.start();
    return () => {
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('online', onResume);
    };
  });

  const ICON: Record<Tab, IconName> = {
    snap: 'snap',
    heart: 'heart',
    question: 'question',
    add: 'add',
    glance: 'home',
    settings: 'settings',
  };
  const ready = $derived($sync.status === 'ready' && !!$sync.me && installSeen);
</script>

<Look me={$sync.me} partner={$sync.partner} />

<div class="backdrop">
  <PoolScene me={$sync.me} partner={$sync.partner} decor={!(ready && active === 'glance')} />
</div>

<div class="layer">
  {#if resetting && $sync.status === 'ready'}
    <NewPassword {sync} onDone={finishReset} />
  {:else}
    <Onboarding {sync} app={$sync} demo={fake}>
      {#if !installSeen}
        <InstallGuide onDone={finishInstall} />
      {:else}
        <h1 class="sr-only">
          {active === 'glance' ? t('scene.title') : t(`phone.tab.${active}` as MessageKey)}
        </h1>
        <div class="top"><Strip me={$sync.me} partner={$sync.partner} /></div>
        {#if active === 'settings'}
          <main class="sheet scroll">
            <SettingsPage {sync} app={$sync} version={__APP_VERSION__} />
          </main>
        {:else if active !== 'glance'}
          <main class="sheet">
            <div class="panel stack">
              <h2 class="row">
                <Icon name={ICON[active]} />{t(`phone.tab.${active}` as MessageKey)}
              </h2>
              <p class="muted small">{t('home.comingSoon')}</p>
            </div>
          </main>
        {/if}
        <div class="bottom">
          <IconNav
            label={t('phone.tabs')}
            current={active}
            items={tabs.map((tab) => ({
              key: tab,
              icon: ICON[tab],
              label: t(`phone.tab.${tab}` as MessageKey),
            }))}
            onPick={(tab) => (active = tab)}
          />
        </div>
      {/if}
    </Onboarding>
  {/if}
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
    min-height: 100dvh;
    pointer-events: none;
  }
  .layer > :global(*) {
    pointer-events: auto;
  }
  .top {
    position: fixed;
    top: env(safe-area-inset-top);
    left: 0;
    right: 0;
  }
  .sheet {
    position: fixed;
    top: calc(36 * var(--P) + env(safe-area-inset-top));
    bottom: calc(var(--hit) + 14 * var(--P) + env(safe-area-inset-bottom));
    left: var(--space-1);
    right: var(--space-1);
    padding: var(--space-1) 0;
  }
  .bottom {
    position: fixed;
    bottom: calc(4 * var(--P) + env(safe-area-inset-bottom));
    left: 50%;
    transform: translateX(-50%);
  }
</style>
