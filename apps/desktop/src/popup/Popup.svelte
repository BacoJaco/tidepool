<script lang="ts">
  import { invoke } from '@tauri-apps/api/core';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { t } from '@tidepool/core/i18n';
  import HeartButton from '@tidepool/ui/components/HeartButton.svelte';
  import PoolScene from '@tidepool/ui/components/PoolScene.svelte';
  import QuestionCard from '@tidepool/ui/components/QuestionCard.svelte';
  import Strip from '@tidepool/ui/components/Strip.svelte';
  import { sceneWeather } from '@tidepool/ui/data/weather.svelte.ts';
  import Icon from '@tidepool/ui/components/Icon.svelte';
  import Look from '@tidepool/ui/components/Look.svelte';
  import { onMount } from 'svelte';
  import { connectBus } from '../bus/bus.ts';
  import type { PopupViewModel } from '../bus/protocol.ts';
  import { tauriTransport } from '../bus/tauri-transport.ts';

  let vm = $state<PopupViewModel | null>(null);
  let unreachable = $state(false);
  let heartsIn = $state(0);
  let bus: Awaited<ReturnType<typeof connectBus>> | null = null;

  const partner = $derived(vm?.partner ?? null);

  async function loadDraft(day: string): Promise<string> {
    const res = await bus?.request<string>({ t: 'question:draftGet', day });
    return res?.ok ? res.data : '';
  }

  function saveDraft(day: string, body: string) {
    void bus?.request({ t: 'question:draftSet', day, body });
  }

  async function submitAnswer(body: string): Promise<string | null> {
    if (!bus) return t('popup.offline');
    const res = await bus.request({ t: 'question:submit', body });
    if (res.ok) return null;
    return res.error === 'offline' ? t('popup.offline') : t('error.server');
  }

  async function sendHeart(): Promise<string | null> {
    if (!bus) return t('popup.offline');
    const res = await bus.request({ t: 'ping:send' });
    if (res.ok) return null;
    return res.error === 'rate_limited'
      ? t('error.rate_limited')
      : res.error === 'offline'
        ? t('error.offline')
        : t('error.server');
  }

  async function refresh() {
    if (!bus) return;
    const res = await bus.request<PopupViewModel>({ t: 'snapshot:get' });
    if (res.ok) {
      vm = res.data;
      unreachable = false;
    } else unreachable = true;
  }

  let pauseMenu = $state(false);
  async function pause(until: 'hour' | 'tomorrow' | 'off') {
    pauseMenu = false;
    await bus?.request({ t: 'notify:pause', until });
  }

  async function shuffle() {
    await bus?.request({ t: 'bucket:shuffle' });
  }

  const hide = () => void getCurrentWindow().hide();
  const openMain = (route?: string) => void invoke('open_main', { route: route ?? null });
  const quit = () => void invoke('app_quit');

  onMount(() => {
    let stopped = false;
    const offs: (() => void)[] = [];
    void connectBus(tauriTransport('host'), (e) => {
      if (e.t === 'vm:update') {
        vm = e.vm;
        unreachable = false;
      } else if (e.t === 'heart:in') heartsIn += 1;
    }).then((b) => {
      if (stopped) return b.stop();
      bus = b;
      void refresh();
    });
    void getCurrentWindow()
      .onFocusChanged(({ payload: focused }) => {
        if (focused) void refresh();
      })
      .then((off) => offs.push(off));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      stopped = true;
      bus?.stop();
      offs.forEach((off) => off());
      window.removeEventListener('keydown', onKey);
    };
  });
</script>

<Look me={vm?.me ?? null} partner={vm?.partner ?? null} fit={[380, 560]} />

<main class="panel">
  {#if unreachable}
    <div class="message stack">
      <p>{t('popup.offline')}</p>
      <button onclick={refresh}>{t('popup.retry')}</button>
    </div>
  {:else if !vm || vm.status === 'loading'}
    <p class="message muted">{t('popup.loading')}</p>
  {:else if vm.status === 'signedOut'}
    <p class="message">{t('popup.signedOut')}</p>
  {:else}
    <header>
      {#if partner}
        <h1 class="sr-only">{partner.displayName}</h1>
        <Strip me={vm.me} {partner} weather={vm.weather} next={vm.next} />
      {:else}
        <h1>{t('app.name')}</h1>
        <p class="muted small">{t('popup.unpaired')}</p>
      {/if}
    </header>
    <div class="scene">
      <PoolScene
        me={vm.me}
        partner={vm.partner}
        weather={sceneWeather(vm.weather.me)}
        onHeart={() => void sendHeart()}
        {heartsIn}
      />
    </div>
    {#if partner && vm.snap}
      <button
        type="button"
        class="snaps"
        onclick={() => openMain('swaps')}
        title={t('swaps.title')}
      >
        {#each [{ who: t('popup.snapYou'), sent: vm.snap.mine, thumb: vm.snap.mineThumb, them: false }, { who: partner.displayName, sent: vm.snap.theirs, thumb: vm.snap.theirsThumb, them: true }] as c (c.them)}
          <span class="chip small" class:them={c.them}>
            {#if c.thumb}<img src={c.thumb} alt="" />{/if}
            {c.who}
            {c.sent ? t('popup.snapDone') : t('popup.snapWaiting')}
          </span>
        {/each}
      </button>
    {/if}
    {#if partner}
      <div class="idea small">
        <Icon name="pail" scale={1} />
        {#if vm.idea}
          <button type="button" class="link" onclick={() => openMain('bucket')}>
            {t('popup.idea')}: {vm.idea.title}
          </button>
          <button type="button" class="link shuffle" onclick={shuffle}>{t('popup.shuffle')}</button>
        {:else}
          <button type="button" class="link" onclick={() => openMain('bucket')}>
            {t('popup.noIdeas')}
          </button>
        {/if}
      </div>
    {/if}
    {#if partner && vm.question}
      <div class="question">
        <QuestionCard
          compact
          question={vm.question}
          {partner}
          {loadDraft}
          {saveDraft}
          onSubmit={submitAnswer}
        />
      </div>
    {/if}
    {#if partner}
      <HeartButton onSend={sendHeart} tally={vm.hearts} partnerName={partner.displayName} />
    {/if}
    {#if vm.offline}<p class="muted small offline">{t('popup.offline')}</p>{/if}
  {/if}

  {#if pauseMenu}
    <div class="pausemenu" role="group" aria-label={t('notify.pause')}>
      <button type="button" onclick={() => pause('hour')}>{t('notify.pauseHour')}</button>
      <button type="button" onclick={() => pause('tomorrow')}>{t('notify.pauseTomorrow')}</button>
    </div>
  {/if}
  <footer>
    <button class="primary" onclick={() => openMain()}>{t('popup.open')}</button>
    {#if vm && vm.status !== 'signedOut'}
      <button
        class="icon"
        class:on={vm.paused}
        title={vm.paused ? t('popup.resume') : t('popup.pause')}
        aria-label={vm.paused ? t('popup.resume') : t('popup.pause')}
        aria-expanded={vm.paused ? undefined : pauseMenu}
        onclick={() => (vm?.paused ? pause('off') : (pauseMenu = !pauseMenu))}
      >
        <Icon name={vm.paused ? 'sleep' : 'bell'} />
      </button>
    {/if}
    <button
      class="icon"
      title={t('popup.settings')}
      aria-label={t('popup.settings')}
      onclick={() => openMain('settings')}
    >
      <Icon name="settings" />
    </button>
    <button class="icon quit" title={t('popup.quit')} aria-label={t('popup.quit')} onclick={quit}>
      <Icon name="close" />
    </button>
  </footer>
</main>

<style>
  :global(html),
  :global(body) {
    background: transparent;
    overflow: hidden;
  }
  .panel {
    box-sizing: border-box;
    height: 100vh;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-2);
  }
  header h1 {
    font-family: var(--font-body);
    font-size: var(--fs-body);
    line-height: var(--lh-body);
  }
  header p {
    margin: 0;
  }
  .scene {
    border: var(--frame-w) solid transparent;
    border-image: var(--field) 3 fill / var(--frame-w) stretch;
  }
  .scene {
    flex: 1;
    min-height: calc(90 * var(--P));
  }
  .snaps {
    display: flex;
    gap: var(--space-1);
    min-height: 0;
    padding: 0;
    border: none;
    border-image: none;
    background: none;
    justify-content: center;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    gap: calc(3 * var(--P));
    color: var(--accent-strong);
  }
  .chip.them {
    color: var(--partner);
  }
  .chip img {
    width: calc(18 * var(--P));
    height: calc(24 * var(--P));
    object-fit: cover;
  }
  .idea {
    display: flex;
    align-items: center;
    gap: calc(4 * var(--P));
    color: var(--accent-strong);
  }
  .idea .link {
    min-height: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .idea .shuffle {
    flex: none;
    margin-left: auto;
  }
  .question {
    flex: none;
    max-height: 45vh;
    overflow-y: auto;
    padding: var(--space-1);
    border: var(--frame-w) solid transparent;
    border-image: var(--panel-frame, var(--frame)) 3 fill / var(--frame-w) stretch;
  }
  .message {
    flex: 1;
    display: grid;
    place-content: center;
    text-align: center;
    margin: 0;
  }
  .offline {
    margin: 0;
  }
  .pausemenu {
    display: flex;
    gap: var(--space-1);
    justify-content: flex-end;
  }
  .icon.on {
    color: var(--accent-strong);
  }
  footer {
    display: flex;
    gap: var(--space-1);
    align-items: center;
  }
  footer .primary {
    margin-right: auto;
  }
  .icon {
    display: grid;
    place-items: center;
    width: var(--hit);
    padding: 0;
  }
</style>
