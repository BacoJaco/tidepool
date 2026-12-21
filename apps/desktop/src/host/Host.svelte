<script lang="ts">
  import { invoke } from '@tauri-apps/api/core';
  import { heartsToday, nextEvent, t } from '@tidepool/core';
  import EventsPage from '@tidepool/ui/components/EventsPage.svelte';
  import HeartButton from '@tidepool/ui/components/HeartButton.svelte';
  import QuestionPage from '@tidepool/ui/components/QuestionPage.svelte';
  import SwapsPage from '@tidepool/ui/components/SwapsPage.svelte';
  import ScrapbookPage from '@tidepool/ui/components/ScrapbookPage.svelte';
  import BucketPage from '@tidepool/ui/components/BucketPage.svelte';
  import {
    fromPlaceKey,
    LiveWeather,
    placeKey,
    sceneWeather,
  } from '@tidepool/ui/data/weather.svelte.ts';
  import Onboarding from '@tidepool/ui/components/Onboarding.svelte';
  import PoolScene from '@tidepool/ui/components/PoolScene.svelte';
  import SettingsPage from '@tidepool/ui/components/SettingsPage.svelte';
  import IconNav from '@tidepool/ui/components/IconNav.svelte';
  import Look from '@tidepool/ui/components/Look.svelte';
  import Strip from '@tidepool/ui/components/Strip.svelte';
  import { onMount } from 'svelte';
  import { isTauri } from '../platform/secure-store.ts';
  import { tauriSave } from '../platform/save-file.ts';
  import { backend } from './backend.ts';
  import DesktopSettings from './DesktopSettings.svelte';
  import { noteState } from './diagnostics.ts';
  import { enableAutostartOnce } from './autostart.ts';
  import { startShell, type Shell } from './shell.ts';
  import TrayTour from './TrayTour.svelte';
  import UpdateBar from './UpdateBar.svelte';
  import { Updates } from './updates.ts';

  const { sync, fake, weather } = backend;
  const live = new LiveWeather(weather);
  const meAt = $derived(placeKey($sync.me));
  const partnerAt = $derived(placeKey($sync.partner));
  $effect(() => live.track(fromPlaceKey(meAt), fromPlaceKey(partnerAt)));

  // Installed builds only: a dev build has nothing to update.
  const updates = isTauri() && import.meta.env.PROD ? new Updates() : null;

  let shell: Shell | null = $state(null);
  $effect(() => shell?.setWeather({ me: live.me, partner: live.partner }));

  /** Counts hearts from your partner, so the scene can play each one arriving. */
  let heartsIn = $state(0);

  let now = $state(new Date());

  async function sendHeart(): Promise<string | null> {
    const res = await sync.sendHeart();
    return res.ok ? null : res.error.message;
  }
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
    const offHearts = sync.onHearts(() => (heartsIn += 1));
    const tick = setInterval(() => (now = new Date()), 60_000);
    const stopUpdates = updates?.start();
    let unmounted = false;
    if (isTauri()) {
      void startShell(sync).then((s) => (unmounted ? s.stop() : (shell = s)));
      void enableAutostartOnce();
    }
    return () => {
      unmounted = true;
      shell?.stop();
      stopUpdates?.();
      offHearts();
      clearInterval(tick);
      offNotes();
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('focus', onResume);
      window.removeEventListener('online', onResume);
    };
  });

  const page = $derived(
    route === '/settings'
      ? 'settings'
      : route === '/events'
        ? 'events'
        : route === '/question'
          ? 'question'
          : route === '/swaps'
            ? 'swaps'
            : route === '/scrapbook' || route.startsWith('/scrapbook/')
              ? 'scrapbook'
              : route === '/bucket'
                ? 'bucket'
                : 'home',
  );
  const home = $derived(page === 'home');
  const next = $derived(nextEvent($sync.events, now));
  const tally = $derived(
    $sync.session && $sync.me
      ? heartsToday($sync.pings, $sync.session.userId, now, $sync.me.timezone)
      : null,
  );
  // Paired as Onboarding decides it; before that its cards cover the beach, so no name tags.
  const paired = $derived(
    ($sync.space?.memberIds.length ?? 0) >= 2 || $sync.space?.status === 'dissolved',
  );
  const setup = $derived(
    $sync.status === 'signedOut' || ($sync.status === 'ready' && (!$sync.me || !paired)),
  );
  /** The tray popup's window grows with the zoom, so it shows as much as before. */
  const sizePopup = (zoom: number) => {
    if (isTauri()) void invoke('popup_set_zoom', { zoom }).catch(() => undefined);
  };
  const ready = $derived($sync.status === 'ready' && !!$sync.me && paired && tourDone);
  const go = (r: string) => (location.hash = '#' + r);
</script>

{#snippet desktopSection()}<DesktopSettings app={$sync} {updates} />{/snippet}

<Look me={$sync.me} partner={$sync.partner} {setup} zoomKeys onZoom={sizePopup} />

<div class="backdrop">
  <PoolScene
    me={$sync.me}
    partner={$sync.partner}
    weather={sceneWeather(live.me)}
    decor={!(ready && home)}
    onHeart={() => void sendHeart()}
    {heartsIn}
  />
</div>

<div class="layer">
  {#if updates}<UpdateBar {updates} />{/if}
  <Onboarding {sync} app={$sync} demo={fake}>
    {#if !tourDone}
      <TrayTour onDone={finishTour} />
    {:else}
      <h1 class="sr-only">
        {home
          ? t('scene.title')
          : page === 'events'
            ? t('events.title')
            : page === 'question'
              ? t('question.title')
              : page === 'swaps'
                ? t('swaps.title')
                : page === 'scrapbook'
                  ? t('book.title')
                  : page === 'bucket'
                    ? t('bucket.title')
                    : t('nav.settings')}
      </h1>
      <div class="top">
        <Strip
          me={$sync.me}
          partner={$sync.partner}
          weather={{ me: live.me, partner: live.partner }}
          {next}
          note={$sync.partner ? t('scene.hint') : t('home.comingSoon')}
          onNext={() => go('/events')}
        />
      </div>
      {#if page === 'settings'}
        <div class="sheet scroll">
          <SettingsPage
            {sync}
            app={$sync}
            version={__APP_VERSION__}
            extra={isTauri() ? desktopSection : undefined}
            extraLabel={t('settings.desktop')}
            notifications={isTauri()}
            saveFile={isTauri() ? tauriSave : undefined}
          />
        </div>
      {:else if page === 'scrapbook'}
        <div class="sheet scroll">
          <ScrapbookPage
            {sync}
            app={$sync}
            path={route.slice('/scrapbook'.length + 1)}
            go={(p) => go(p ? `/scrapbook/${p}` : '/scrapbook')}
          />
        </div>
      {:else if page === 'bucket'}
        <div class="sheet scroll">
          <BucketPage
            {sync}
            app={$sync}
            onMemory={(id) => go(`/scrapbook/new/bucket/${id}`)}
            onOpenMemory={(id) => go(`/scrapbook/${id}`)}
          />
        </div>
      {:else if page === 'swaps'}
        <div class="sheet scroll">
          <SwapsPage {sync} app={$sync} />
        </div>
      {:else if page === 'question'}
        <div class="sheet scroll">
          <QuestionPage {sync} app={$sync} />
        </div>
      {:else if page === 'events'}
        <div class="sheet scroll">
          <EventsPage {sync} app={$sync} />
        </div>
      {/if}
      <div class="bottom">
        {#if home && $sync.partner}
          <HeartButton onSend={sendHeart} {tally} partnerName={$sync.partner.displayName} />
        {/if}
        <IconNav
          label={t('nav.label')}
          current={'/' + page}
          items={[
            { key: '/home', icon: 'home', label: t('nav.home') },
            { key: '/question', icon: 'question', label: t('nav.question') },
            { key: '/swaps', icon: 'snap', label: t('nav.swaps') },
            { key: '/scrapbook', icon: 'book', label: t('nav.scrapbook') },
            { key: '/bucket', icon: 'pail', label: t('nav.bucket') },
            { key: '/events', icon: 'calendar', label: t('nav.plans') },
            { key: '/settings', icon: 'settings', label: t('nav.settings') },
          ]}
          onPick={(k) => go(k === '/' + page && !home ? '/home' : k)}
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
    top: calc(36 * var(--P) + var(--demo-h, 0px));
    bottom: calc(var(--hit) + 14 * var(--P));
    left: 50%;
    transform: translateX(-50%);
    width: min(calc(540 * var(--P)), calc(100% - 2 * var(--space-2)));
    padding: var(--space-1) 0;
    animation: rise 0.15s steps(3) both;
  }
  /* A short fade with a small lift, so a quick click after switching lands where it looks. */
  @keyframes rise {
    from {
      opacity: 0;
      transform: translate(-50%, 6px);
    }
    to {
      opacity: 1;
      transform: translateX(-50%);
    }
  }
  .bottom {
    position: fixed;
    bottom: calc(4 * var(--P));
    left: 50%;
    transform: translateX(-50%);
    display: grid;
    justify-items: center;
    gap: calc(4 * var(--P));
  }
</style>
