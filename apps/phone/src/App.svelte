<script lang="ts">
  import { t, type MessageKey } from '@tidepool/core';
  import Card from '@tidepool/ui/components/Card.svelte';
  import Onboarding from '@tidepool/ui/components/Onboarding.svelte';
  import SettingsPage from '@tidepool/ui/components/SettingsPage.svelte';
  import { AVATAR_EMOJI, themeForAvatar } from '@tidepool/ui/tokens';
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

  $effect(() => {
    const theme = themeForAvatar($sync.me?.avatarId);
    document.body.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'fish' ? '#1a1016' : '#0f1222');
  });
</script>

{#if resetting && $sync.status === 'ready'}
  <NewPassword {sync} onDone={finishReset} />
{:else}
  <Onboarding {sync} app={$sync} demo={fake}>
    {#if !installSeen}
      <InstallGuide onDone={finishInstall} />
    {:else}
      <main>
        {#if active === 'settings'}
          <SettingsPage {sync} app={$sync} version={__APP_VERSION__} />
        {:else if active === 'glance'}
          <div class="stack">
            <h1 class="pixel brand">{t('app.name')}</h1>
            <Card>
              <div class="row">
                <span class="emoji" aria-hidden="true">
                  {AVATAR_EMOJI[$sync.me?.avatarId ?? ''] ?? '✨'}
                </span>
                <span class="emoji" aria-hidden="true">
                  {AVATAR_EMOJI[$sync.partner?.avatarId ?? ''] ?? '✨'}
                </span>
              </div>
              {#if $sync.partner}<p>{t('home.paired', { name: $sync.partner.displayName })}</p>{/if}
              <p class="muted small">{t('home.comingSoon')}</p>
            </Card>
          </div>
        {:else}
          <div class="stack">
            <h1>{t(`phone.tab.${active}` as MessageKey)}</h1>
            <p class="muted">{t('home.comingSoon')}</p>
          </div>
        {/if}
      </main>

      <nav aria-label="Tabs">
        {#each tabs as tab (tab)}
          <button
            class:active={active === tab}
            aria-current={active === tab ? 'page' : undefined}
            onclick={() => (active = tab)}
          >
            {t(`phone.tab.${tab}` as MessageKey)}
          </button>
        {/each}
      </nav>
    {/if}
  </Onboarding>
{/if}

<style>
  main {
    padding: calc(var(--space-3) + env(safe-area-inset-top)) var(--space-2) 96px;
  }
  .brand {
    color: var(--accent);
    font-size: var(--fs-28);
  }
  .emoji {
    font-size: 40px;
  }
  nav {
    position: fixed;
    inset: auto 0 0 0;
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    padding-bottom: env(safe-area-inset-bottom);
    background: var(--surface-1);
    border-top: 1px solid color-mix(in srgb, var(--metal) 30%, transparent);
  }
  nav button {
    min-height: 56px;
    padding: 4px;
    background: none;
    border: 0;
    border-radius: 0;
    color: var(--text-muted);
    font-size: var(--fs-12);
  }
  nav button.active {
    color: var(--accent);
  }
</style>
