<script lang="ts">
  import { heartsToday, nextEvent, t, type MessageKey } from '@tidepool/core';
  import BucketIdeaForm from '@tidepool/ui/components/BucketIdeaForm.svelte';
  import EntryForm from '@tidepool/ui/components/EntryForm.svelte';
  import EventsPage from '@tidepool/ui/components/EventsPage.svelte';
  import LatestMemories from '@tidepool/ui/components/LatestMemories.svelte';
  import HeartButton from '@tidepool/ui/components/HeartButton.svelte';
  import QuestionPage from '@tidepool/ui/components/QuestionPage.svelte';
  import SnapPage from '@tidepool/ui/components/SnapPage.svelte';
  import {
    fromPlaceKey,
    LiveWeather,
    placeKey,
    sceneWeather,
  } from '@tidepool/ui/data/weather.svelte.ts';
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
  import { Pwa } from './pwa.svelte.ts';

  const { sync, fake, weather } = backend;
  const live = new LiveWeather(weather);
  const meAt = $derived(placeKey($sync.me));
  const partnerAt = $derived(placeKey($sync.partner));
  $effect(() => live.track(fromPlaceKey(meAt), fromPlaceKey(partnerAt)));

  let heartsIn = $state(0);
  let now = $state(new Date());
  const next = $derived(nextEvent($sync.events, now));
  const tally = $derived(
    $sync.session && $sync.me
      ? heartsToday($sync.pings, $sync.session.userId, now, $sync.me.timezone)
      : null,
  );

  async function sendHeart(): Promise<string | null> {
    const res = await sync.sendHeart();
    return res.ok ? null : res.error.message;
  }
  const INSTALL_KEY = 'tidepool.installSeen';

  const tabs = ['snap', 'heart', 'question', 'add', 'glance', 'settings'] as const;
  type Tab = (typeof tabs)[number];
  const isTab = (x: string | null): x is Tab => tabs.includes(x as Tab);
  // A tapped notification opens the app at ?tab=… (or tells an open app which tab to show).
  const startTab = new URLSearchParams(location.search).get('tab');
  let active: Tab = $state(isTab(startTab) ? startTab : 'glance');
  const pwa = new Pwa(
    () => sync,
    (tab) => {
      if (isTab(tab)) active = tab;
    },
  );
  let pushError = $state('');
  async function enablePush() {
    pushError = '';
    if (!(await pwa.enable()) && pwa.push === 'off') pushError = t('notify.push.failed');
  }
  // The Add tab holds two forms: a memory for the scrapbook, or a plan.
  let adding: 'memory' | 'idea' | 'plan' = $state('memory');
  let saved = $state(0);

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

  const ICON: Record<Tab, IconName> = {
    snap: 'snap',
    heart: 'heart',
    question: 'question',
    add: 'add',
    glance: 'home',
    settings: 'settings',
  };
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
    me={$sync.me}
    partner={$sync.partner}
    weather={sceneWeather(live.me)}
    decor={!(ready && active === 'glance')}
    onHeart={() => void sendHeart()}
    {heartsIn}
  />
</div>

<div class="layer">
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
        <h1 class="sr-only">
          {active === 'glance' ? t('scene.title') : t(`phone.tab.${active}` as MessageKey)}
        </h1>
        <div class="top">
          <Strip
            me={$sync.me}
            partner={$sync.partner}
            weather={{ me: live.me, partner: live.partner }}
            {next}
            onNext={() => ((active = 'add'), (adding = 'plan'))}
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
        {:else if active === 'snap' && $sync.partner}
          <main class="sheet scroll">
            <SnapPage {sync} app={$sync} />
          </main>
        {:else if active === 'question' && $sync.partner}
          <main class="sheet scroll">
            <QuestionPage {sync} app={$sync} />
          </main>
        {:else if active === 'add'}
          <main class="sheet scroll stack">
            <div class="glass switch" role="group" aria-label={t('phone.tab.add')}>
              {#each ['memory', 'idea', 'plan'] as const as k (k)}
                <button type="button" aria-pressed={adding === k} onclick={() => (adding = k)}>
                  {t(`phone.add.${k}`)}
                </button>
              {/each}
            </div>
            {#if adding === 'plan'}
              <EventsPage {sync} app={$sync} />
            {:else if adding === 'idea'}
              <div class="panel"><BucketIdeaForm {sync} /></div>
            {:else}
              <div class="panel">
                {#key saved}
                  <EntryForm
                    {sync}
                    app={$sync}
                    onDone={() => (saved += 1)}
                    onCancel={() => (saved += 1)}
                  />
                {/key}
              </div>
            {/if}
          </main>
        {:else if active === 'heart' && $sync.partner}
          <main class="sheet">
            <div class="panel stack center">
              <h2>{t('phone.tab.heart')}</h2>
              <HeartButton big onSend={sendHeart} {tally} partnerName={$sync.partner.displayName} />
            </div>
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
        {#if active === 'glance' && ready}
          <div class="latest"><LatestMemories {sync} app={$sync} /></div>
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
    top: calc(36 * var(--P) + var(--demo-h, 0px) + env(safe-area-inset-top));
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
  .switch {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: calc(3 * var(--P));
  }
  .switch [aria-pressed='false'] {
    opacity: 0.6;
  }
  .latest {
    position: fixed;
    bottom: calc(var(--hit) + 18 * var(--P) + env(safe-area-inset-bottom));
    left: var(--space-1);
    right: var(--space-1);
  }
  .update {
    position: fixed;
    z-index: 10;
    top: calc(40 * var(--P) + env(safe-area-inset-top));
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
  .center {
    justify-items: center;
    text-align: center;
  }
</style>
