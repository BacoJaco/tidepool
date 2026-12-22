<script lang="ts">
  import { invoke } from '@tauri-apps/api/core';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { actionsToday, nextPlan, t, type PokeKind } from '@tidepool/core';
  import ActionMenu from '@tidepool/ui/components/ActionMenu.svelte';
  import NextPage from '@tidepool/ui/components/NextPage.svelte';
  import TodayBar from '@tidepool/ui/components/TodayBar.svelte';
  import TodayPanel from '@tidepool/ui/components/TodayPanel.svelte';
  import UsPage from '@tidepool/ui/components/UsPage.svelte';
  import { readSeenDay, saveSeenDay, todayDone } from '@tidepool/ui/data/today.ts';
  import {
    fromPlaceKey,
    LiveWeather,
    placeKey,
    sceneWeather,
  } from '@tidepool/ui/data/weather.svelte.ts';
  import Onboarding from '@tidepool/ui/components/Onboarding.svelte';
  import PoolScene from '@tidepool/ui/components/PoolScene.svelte';
  import SettingsPage from '@tidepool/ui/components/SettingsPage.svelte';
  import CornerButton from '@tidepool/ui/components/CornerButton.svelte';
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

  let scene: PoolScene | undefined = $state();
  /** Your partner's character can't be hit for now. */
  let dizzy = $state(false);

  /** From the Action button. A failed hit or kiss is reported over the beach instead. */
  async function act(action: 'heart' | PokeKind): Promise<string | null> {
    if (action !== 'heart') {
      await scene?.poke(action);
      return null;
    }
    scene?.showHeart();
    return sendHeart();
  }

  async function sendPoke(kind: PokeKind): Promise<string | null> {
    const res = await sync.sendPoke(kind);
    return res.ok ? null : res.error.message;
  }

  /** False while the window is hidden in the tray or minimised: hits and kisses wait. */
  async function watching(): Promise<boolean> {
    if (document.visibilityState !== 'visible') return false;
    if (!isTauri()) return true;
    const win = getCurrentWindow();
    return (await win.isVisible()) && !(await win.isMinimized());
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

  type Page = 'home' | 'question' | 'snap' | 'today' | 'us' | 'next' | 'settings';
  const PAGES: readonly string[] = ['question', 'snap', 'today', 'us', 'next', 'settings'];
  /** Routes are #/<page>, and #/us/<memory> inside Us. */
  const page = $derived.by((): Page => {
    const first = route.split('/')[1] ?? '';
    return PAGES.includes(first) ? (first as Page) : 'home';
  });
  const TITLES = {
    home: 'scene.title',
    question: 'question.title',
    snap: 'snap.title',
    today: 'today.title',
    us: 'nav.us',
    next: 'nav.next',
    settings: 'nav.settings',
  } as const;
  /** Today's question and snapshots open over the beach. */
  const today = $derived(page === 'question' || page === 'snap' || page === 'today' ? page : null);
  let seenDay = $state(readSeenDay());
  $effect(() => {
    const t = $sync.today;
    if (today && t && todayDone(t) && seenDay !== t.day) saveSeenDay((seenDay = t.day));
  });
  const home = $derived(page === 'home');
  const next = $derived(nextPlan($sync.bucket, now));
  const counts = $derived(
    $sync.session && $sync.me
      ? actionsToday($sync, $sync.session.userId, now, $sync.me.timezone)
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
    bind:this={scene}
    bind:partnerDizzy={dizzy}
    me={$sync.me}
    partner={$sync.partner}
    weather={sceneWeather(live.me)}
    decor={!(ready && home)}
    onHeart={() => void sendHeart()}
    {heartsIn}
    pokes={$sync.pokes}
    onPoke={sendPoke}
    onPokesSeen={(ids) => void sync.markPokesSeen(ids)}
    {watching}
  />
</div>

<div class="layer">
  {#if updates}<UpdateBar {updates} />{/if}
  <Onboarding {sync} app={$sync} demo={fake}>
    {#if !tourDone}
      <TrayTour onDone={finishTour} />
    {:else}
      <h1 class="sr-only">{t(TITLES[page])}</h1>
      <div class="top">
        <Strip
          me={$sync.me}
          partner={$sync.partner}
          weather={{ me: live.me, partner: live.partner }}
          {next}
          note={$sync.partner ? t('scene.hint') : t('home.comingSoon')}
          onNext={() => go('/next')}
        />
        <CornerButton
          icon="settings"
          label={t('nav.settings')}
          current={page === 'settings'}
          onclick={() => go(page === 'settings' ? '/home' : '/settings')}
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
      {:else if page === 'us'}
        <div class="sheet scroll">
          <UsPage
            {sync}
            app={$sync}
            path={route.slice('/us/'.length)}
            go={(p) => go(p ? `/us/${p}` : '/us')}
          />
        </div>
      {:else if page === 'next'}
        <div class="sheet scroll">
          <NextPage
            {sync}
            app={$sync}
            onMemory={(id) => go(`/us/new/bucket/${id}`)}
            onOpenMemory={(id) => go(`/us/${id}`)}
          />
        </div>
      {:else if today}
        <div class="sheet scroll">
          <TodayPanel {sync} app={$sync} show={today} onClose={() => go('/home')} />
        </div>
      {/if}
      <div class="bottom">
        {#if home && $sync.partner}
          <TodayBar app={$sync} {seenDay} onOpen={(what) => go(`/${what}`)} />
        {/if}
        {#snippet actions()}
          <ActionMenu onAct={act} {counts} {dizzy} partnerName={$sync.partner?.displayName ?? ''} />
        {/snippet}
        <IconNav
          drawer={$sync.partner
            ? {
                icon: 'action',
                label: t('action.title'),
                content: actions,
                onOpen: () => go('/home'),
              }
            : undefined}
          label={t('nav.label')}
          current={today ? '/home' : `/${page}`}
          items={[
            { key: '/home', icon: 'home', label: t('nav.home') },
            { key: '/us', icon: 'hearts', label: t('nav.us') },
            { key: '/next', icon: 'calendar', label: t('nav.next') },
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
    display: flex;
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
