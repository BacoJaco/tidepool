// Desktop shell wiring for the host window: serves the popup over the bus, keeps the tray icon
// and tooltip current, follows "open at route" requests, and refreshes after sleep.

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { t, type Profile, type SyncService, type SyncState } from '@tidepool/core';
import { AVATAR_EMOJI } from '@tidepool/ui/tokens';
import { serveBus } from '../bus/bus.ts';
import { popupViewModel } from '../bus/view-model.ts';
import { tauriTransport } from '../bus/tauri-transport.ts';

type TrayState = 'idle' | 'unread' | 'heart-incoming' | 'offline' | 'paused-backend';

/** "Tidepool · 🐢 3:42 PM", the partner's local time; just the name when not paired. */
export function tooltipText(partner: Profile | null, now: Date): string {
  if (!partner) return t('app.name');
  let time: string;
  try {
    time = new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: partner.timezone,
    }).format(now);
  } catch {
    time = '';
  }
  const who = AVATAR_EMOJI[partner.avatarId ?? ''] ?? partner.displayName;
  return [t('app.name'), `${who} ${time}`.trim()].join(' · ');
}

export function trayStateFor(s: SyncState): TrayState {
  return s.offline || s.status === 'unavailable' ? 'offline' : 'idle';
}

/** Navigate the main window when the popup or a second launch asks for a route. */
export function routeHash(route: string): string {
  return `#/${route}`;
}

export async function startShell(sync: SyncService): Promise<() => void> {
  let state: SyncState | null = null;
  let lastTray: TrayState | null = null;
  let lastTip = '';

  const server = await serveBus(tauriTransport('popup'), async (req) => {
    switch (req.t) {
      case 'snapshot:get':
        return state ? { ok: true, data: popupViewModel(state) } : { ok: false, error: 'offline' };
      case 'window:openMain':
        await invoke('open_main', { route: req.route ?? null });
        return { ok: true, data: null };
      default:
        // Questions, hearts and the bucket list arrive with those features.
        return { ok: false, error: 'unsupported' };
    }
  });

  const refreshTray = () => {
    if (!state) return;
    const tray = trayStateFor(state);
    if (tray !== lastTray) {
      lastTray = tray;
      void invoke('tray_set_state', { state: tray });
    }
    const tip = tooltipText(state.partner, new Date());
    if (tip !== lastTip) {
      lastTip = tip;
      void invoke('tray_set_tooltip', { text: tip });
    }
  };

  const unsub = sync.subscribe((s) => {
    state = s;
    void server.push({ t: 'vm:update', vm: popupViewModel(s) });
    refreshTray();
  });

  const offNav = await listen<string>('nav', (e) => {
    if (typeof e.payload === 'string') location.hash = routeHash(e.payload);
  });

  // A long gap between ticks means the PC slept: refresh everything once it wakes.
  let lastTick = Date.now();
  const timer = setInterval(() => {
    const now = Date.now();
    if (now - lastTick > 90_000) void sync.resume();
    lastTick = now;
    refreshTray();
  }, 30_000);

  return () => {
    clearInterval(timer);
    unsub();
    offNav();
    server.stop();
  };
}
