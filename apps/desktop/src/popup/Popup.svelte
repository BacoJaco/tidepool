<script lang="ts">
  import { invoke } from '@tauri-apps/api/core';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { t } from '@tidepool/core/i18n';
  import PoolScene from '@tidepool/ui/components/PoolScene.svelte';
  import { isAsleep } from '@tidepool/ui/scene/time.ts';
  import Icon from '@tidepool/ui/components/Icon.svelte';
  import Look from '@tidepool/ui/components/Look.svelte';
  import { onMount } from 'svelte';
  import { connectBus } from '../bus/bus.ts';
  import type { PopupViewModel } from '../bus/protocol.ts';
  import { tauriTransport } from '../bus/tauri-transport.ts';

  let vm = $state<PopupViewModel | null>(null);
  let unreachable = $state(false);
  let now = $state(new Date());
  let bus: Awaited<ReturnType<typeof connectBus>> | null = null;

  const partner = $derived(vm?.partner ?? null);
  const theirTime = $derived.by(() => {
    if (!partner) return '';
    try {
      return new Intl.DateTimeFormat(undefined, {
        hour: 'numeric',
        minute: '2-digit',
        timeZone: partner.timezone,
      }).format(now);
    } catch {
      return '';
    }
  });
  const asleep = $derived(
    partner ? isAsleep(now, partner.timezone, partner.sleepStart, partner.sleepEnd) : false,
  );

  async function refresh() {
    if (!bus) return;
    const res = await bus.request<PopupViewModel>({ t: 'snapshot:get' });
    if (res.ok) {
      vm = res.data;
      unreachable = false;
    } else unreachable = true;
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
      }
    }).then((b) => {
      if (stopped) return b.stop();
      bus = b;
      void refresh();
    });
    void getCurrentWindow()
      .onFocusChanged(({ payload: focused }) => {
        if (focused) {
          now = new Date();
          void refresh();
        }
      })
      .then((off) => offs.push(off));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    window.addEventListener('keydown', onKey);
    const tick = setInterval(() => (now = new Date()), 30_000);
    return () => {
      stopped = true;
      bus?.stop();
      offs.forEach((off) => off());
      window.removeEventListener('keydown', onKey);
      clearInterval(tick);
    };
  });
</script>

<Look me={vm?.me ?? null} partner={vm?.partner ?? null} />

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
        <h1>{partner.displayName}</h1>
        <p class="muted small">
          {t('popup.theirTime')}: <span class="time">{theirTime}</span>
          {#if asleep}· {t('popup.asleep')}{/if}
        </p>
      {:else}
        <h1>{t('app.name')}</h1>
        <p class="muted small">{t('popup.unpaired')}</p>
      {/if}
    </header>
    <div class="scene">
      <PoolScene me={vm.me} partner={vm.partner} />
    </div>
    {#if vm.offline}<p class="muted small offline">{t('popup.offline')}</p>{/if}
  {/if}

  <footer>
    <button class="primary" onclick={() => openMain()}>{t('popup.open')}</button>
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
  .time {
    color: var(--ink);
  }
  .scene {
    border: var(--frame-w) solid transparent;
    border-image: var(--field) 3 fill / var(--frame-w) stretch;
  }
  .scene {
    flex: 1;
    min-height: 0;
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
