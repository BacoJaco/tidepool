<script lang="ts">
  import { actionsToday, nextPlan, t, type PokeKind } from '@tidepool/core';
  import CornerButton from '@tidepool/ui/components/CornerButton.svelte';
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
  import IconNav from '@tidepool/ui/components/IconNav.svelte';
  import Look from '@tidepool/ui/components/Look.svelte';
  import Strip from '@tidepool/ui/components/Strip.svelte';
  import { onMount } from 'svelte';
  import { backend } from './backend.ts';
  import InstallGuide from './InstallGuide.svelte';
  import NewPassword from './NewPassword.svelte';
  import { Pwa } from './pwa.svelte.ts';
  import { tabFor, type Tab } from './tabs.ts';

  const { sync, fake, weather } = backend;
  const live = new LiveWeather(weather);
  const meAt = $derived(placeKey($sync.me));
  const partnerAt = $derived(placeKey($sync.partner));
  $effect(() => live.track(fromPlaceKey(meAt), fromPlaceKey(partnerAt)));

  /** The top bar takes two lines when the countdown doesn't fit beside both people. */
  let topHeight = $state(0);
  let heartsIn = $state(0);
  let now = $state(new Date());
  const next = $derived(nextPlan($sync.bucket, now));
  const counts = $derived(
    $sync.session && $sync.me
      ? actionsToday($sync, $sync.session.userId, now, $sync.me.timezone)
      : null,
  );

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

  const INSTALL_KEY = 'tidepool.installSeen';

  // A tapped notification opens the app at ?tab=… (or tells an open app which tab to show).
  let active: Tab = $state(tabFor(new URLSearchParams(location.search).get('tab')));
  /** Which memory or form Us shows; '' is the timeline. */
  let usPath = $state('');
  function openUs(path: string) {
    usPath = path;
    active = 'us';
  }
  /** Today's question and snapshots open over the beach. */
  const today = $derived(
    active === 'question' || active === 'snap' || active === 'today' ? active : null,
  );
  let seenDay = $state(readSeenDay());
  $effect(() => {
    const t = $sync.today;
    if (today && t && todayDone(t) && seenDay !== t.day) saveSeenDay((seenDay = t.day));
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
  const pwa = new Pwa(
    () => sync,
    (tab) => (active = tabFor(tab)),
  );
  let pushError = $state('');
  async function enablePush() {
    pushError = '';
    if (!(await pwa.enable()) && pwa.push === 'off') pushError = t('notify.push.failed');
  }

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
    // A password-reset link: sign in with its token first, then drop it from the address bar.
    void sync.openRecoveryLink(location.search).then((link) => {
      if (link.ok && link.value) history.replaceState(null, '', '/reset');
      return sync.start();
    });
    void pwa.start();
    const offHearts = sync.onHearts(() => (heartsIn += 1));
    const tick = setInterval(() => (now = new Date()), 60_000);
    return () => {
      offHearts();
      clearInterval(tick);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('online', onResume);
    };
  });

  // Paired as Onboarding decides it; before that its cards cover the beach, so no name tags.
  const paired = $derived(
    ($sync.space?.memberIds.length ?? 0) >= 2 || $sync.space?.status === 'dissolved',
  );
  // Sign-in, profile, pairing and a new password are drawn larger.
  const setup = $derived(
    resetting ||
      $sync.status === 'signedOut' ||
      ($sync.status === 'ready' && (!$sync.me || !paired)),
  );
  const ready = $derived($sync.status === 'ready' && !!$sync.me && paired && installSeen);
  // Once signed in, keep this person's push subscription fresh (never prompts).
  const signedInAs = $derived($sync.status === 'ready' ? ($sync.session?.userId ?? null) : null);
  $effect(() => {
    if (signedInAs) void pwa.resume();
  });
</script>

{#snippet pushControl()}
  <div class="stack push">
    {#if pwa.push === 'on'}
      <div class="row">
        <p class="small grow">{t('notify.push.on')}</p>
        <button type="button" onclick={() => pwa.disable()}>{t('notify.push.disable')}</button>
      </div>
    {:else if pwa.push === 'off'}
      <p class="small">{t('notify.push.off')}</p>
      <button type="button" class="primary" onclick={enablePush}>{t('notify.push.enable')}</button>
    {:else}
      <p class="small muted">
        {t(`notify.push.${pwa.push === 'install-first' ? 'installFirst' : pwa.push}`)}
      </p>
    {/if}
    {#if pushError}<p class="error" role="alert">{pushError}</p>{/if}
  </div>
{/snippet}

<Look me={$sync.me} partner={$sync.partner} size={1} {setup} />

<div class="backdrop">
  <PoolScene
    bind:this={scene}
    bind:partnerDizzy={dizzy}
    me={$sync.me}
    partner={$sync.partner}
    weather={sceneWeather(live.me)}
    decor={!(ready && active === 'home')}
    onHeart={() => void sendHeart()}
    {heartsIn}
    pokes={$sync.pokes}
    onPoke={sendPoke}
    onPokesSeen={(ids) => void sync.markPokesSeen(ids)}
  />
</div>

<div class="layer" style:--top-h={`${topHeight}px`}>
  {#if pwa.updateReady}
    <div class="glass update" role="status">
      <p class="small">{t('app.update')}</p>
      <button type="button" class="primary" onclick={() => pwa.applyUpdate()}>
        {t('app.reload')}
      </button>
    </div>
  {/if}
  {#if resetting && $sync.status === 'ready'}
    <NewPassword {sync} onDone={finishReset} />
  {:else}
    <Onboarding {sync} app={$sync} demo={fake}>
      {#if !installSeen}
        <InstallGuide onDone={finishInstall} />
      {:else}
        <h1 class="sr-only">{t(TITLES[active])}</h1>
        <div class="top" bind:offsetHeight={topHeight}>
          <Strip
            me={$sync.me}
            partner={$sync.partner}
            weather={{ me: live.me, partner: live.partner }}
            {next}
            onNext={() => (active = 'next')}
          />
          <CornerButton
            icon="settings"
            label={t('nav.settings')}
            current={active === 'settings'}
            onclick={() => (active = active === 'settings' ? 'home' : 'settings')}
          />
        </div>
        {#if active === 'settings'}
          <main class="sheet scroll">
            <SettingsPage
              {sync}
              app={$sync}
              version={__APP_VERSION__}
              notifications
              notifyChannel="phone"
              {pushControl}
            />
          </main>
        {:else if active === 'us'}
          <main class="sheet scroll">
            <UsPage {sync} app={$sync} path={usPath} go={(p) => (usPath = p)} />
          </main>
        {:else if active === 'next'}
          <main class="sheet scroll">
            <NextPage
              {sync}
              app={$sync}
              onMemory={(id) => openUs(`new/bucket/${id}`)}
              onOpenMemory={openUs}
            />
          </main>
        {:else if today && $sync.partner}
          <main class="sheet scroll">
            <TodayPanel {sync} app={$sync} show={today} camera onClose={() => (active = 'home')} />
          </main>
        {/if}
        <div class="bottom">
          {#if active === 'home' && $sync.partner}
            <TodayBar app={$sync} {seenDay} onOpen={(what) => (active = what)} />
          {/if}
          {#snippet actions()}
            <ActionMenu
              onAct={act}
              {counts}
              {dizzy}
              partnerName={$sync.partner?.displayName ?? ''}
            />
          {/snippet}
          <IconNav
            drawer={$sync.partner
              ? {
                  icon: 'action',
                  label: t('action.title'),
                  content: actions,
                  onOpen: () => (active = 'home'),
                }
              : undefined}
            label={t('nav.label')}
            current={today && today !== 'snap' ? 'home' : active}
            items={[
              { key: 'home', icon: 'home', label: t('nav.home') },
              { key: 'snap', icon: 'snap', label: t('nav.camera') },
              { key: 'us', icon: 'hearts', label: t('nav.us') },
              { key: 'next', icon: 'calendar', label: t('nav.next') },
            ]}
            onPick={(tab: Tab) => {
              // Tapping Us again goes back to the timeline.
              if (tab === 'us') usPath = '';
              active = tab;
            }}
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
    display: flex;
  }
  .sheet {
    position: fixed;
    top: calc(var(--top-h) + 6 * var(--P) + var(--demo-h, 0px) + env(safe-area-inset-top));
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
    display: grid;
    justify-items: center;
    gap: calc(4 * var(--P));
  }
  .update {
    position: fixed;
    z-index: 10;
    top: calc(var(--top-h) + 6 * var(--P) + env(safe-area-inset-top));
    left: var(--space-1);
    right: var(--space-1);
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
  .update p,
  .push p {
    margin: 0;
  }
  .update p,
  .grow {
    flex: 1;
  }
  .row {
    display: flex;
    align-items: center;
    gap: var(--space-1);
  }
</style>
