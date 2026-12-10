<script lang="ts">
  import { t } from '@tidepool/core';
  import Card from '@tidepool/ui/components/Card.svelte';
  import Onboarding from '@tidepool/ui/components/Onboarding.svelte';
  import SettingsPage from '@tidepool/ui/components/SettingsPage.svelte';
  import { AVATAR_EMOJI, themeForAvatar } from '@tidepool/ui/tokens';
  import { onMount } from 'svelte';
  import { backend } from './backend.ts';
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
    return () => {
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
          <SettingsPage {sync} app={$sync} version={__APP_VERSION__} />
        {:else}
          <div class="home stack">
            <h1>{t('home.title')}</h1>
            <Card>
              <div class="pair">
                <span class="emoji" role="img" aria-label={$sync.me?.avatarId ?? ''}>
                  {AVATAR_EMOJI[$sync.me?.avatarId ?? ''] ?? '✨'}
                </span>
                <span class="emoji" role="img" aria-label={$sync.partner?.avatarId ?? ''}>
                  {AVATAR_EMOJI[$sync.partner?.avatarId ?? ''] ?? '✨'}
                </span>
                {#if $sync.partner}
                  <p>{t('home.paired', { name: $sync.partner.displayName })}</p>
                {/if}
              </div>
              <p class="muted small">{t('home.comingSoon')}</p>
            </Card>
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
    max-width: 720px;
  }
  .pair {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-wrap: wrap;
  }
  .emoji {
    font-size: 40px;
  }
</style>
