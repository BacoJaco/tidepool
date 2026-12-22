// Desktop shell wiring for the host window: serves the popup over the bus, keeps the tray icon
// and tooltip current, follows "open at route" requests, and refreshes after sleep.

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { sendNotification } from '@tauri-apps/plugin-notification';
import {
  DEFAULT_NOTIFY,
  DEFAULT_QUIET,
  HeartBurst,
  inQuietHours,
  isPaused,
  nextLocalTime,
  pauseUntil,
  t,
  type Profile,
  type SyncService,
  type SyncState,
} from '@tidepool/core';
import { pickIdea } from '@tidepool/core/bucket';
import type { CurrentWeather } from '@tidepool/core/weather';
import { AVATAR_EMOJI } from '@tidepool/ui/tokens';
import { serveBus } from '../bus/bus.ts';
import type { BusErrorCode } from '../bus/protocol.ts';
import { popupViewModel, type PopupExtras } from '../bus/view-model.ts';
import { tauriTransport } from '../bus/tauri-transport.ts';
import { playChime } from '@tidepool/ui/sound/chime.ts';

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
  if (s.error?.code === 'paused') return 'paused-backend';
  if (s.offline || s.status === 'unavailable') return 'offline';
  // A dot while your partner has answered today's question and you haven't.
  const t = s.today;
  if (t?.partnerAnswered && !t.myAnswer && !s.pendingAnswer) return 'unread';
  // And while your partner has sent today's snapshot and you haven't.
  if (t?.partnerSnapped && !t.mySnapshot) return 'unread';
  return 'idle';
}

/** Notification text when your partner sends their snapshot. Never includes the photo. */
export function snapToastText(from: Profile | null): string {
  const who = AVATAR_EMOJI[from?.avatarId ?? ''] ?? from?.displayName ?? t('app.name');
  return t('snap.toast', { who });
}

/** Notification text when your partner answers. Never includes the answer itself. */
export function answerToastText(from: Profile | null, yourTurn: boolean): string {
  const who = AVATAR_EMOJI[from?.avatarId ?? ''] ?? from?.displayName ?? t('app.name');
  return yourTurn ? t('question.toastTurn', { who }) : t('question.toastDone', { who });
}

/** Navigate the main window when the popup or a second launch asks for a route. */
export function routeHash(route: string): string {
  return `#/${route}`;
}

/** Notification text for a burst of hearts. Never includes anything but who sent them. */
export function heartToastText(from: Profile | null, total: number, first: boolean): string {
  const who = AVATAR_EMOJI[from?.avatarId ?? ''] ?? from?.displayName ?? t('app.name');
  return first ? t('hearts.toastOne', { who }) : t('hearts.toastMany', { who, n: total });
}

export interface Shell {
  stop(): void;
  /** The host keeps the weather fresh; the popup gets it through here. */
  setWeather(w: PopupExtras['weather']): void;
}

export async function startShell(sync: SyncService): Promise<Shell> {
  let state: SyncState | null = null;
  let lastTray: TrayState | null = null;
  let lastTip = '';
  let weather: { me: CurrentWeather | null; partner: CurrentWeather | null } = {
    me: null,
    partner: null,
  };
  let snapThumbs: { mine: string | null; theirs: string | null } = { mine: null, theirs: null };
  let snapKey = '';
  // The idea card keeps its pick until it's checked off, given a date, deleted or shuffled.
  let ideaId: string | null = null;
  const vm = () => {
    const s = state ?? sync.state;
    if (!s.bucket.some((b) => b.id === ideaId && !b.done && !b.dueAt))
      ideaId = pickIdea(s.bucket)?.id ?? null;
    return popupViewModel(s, { weather, now: new Date(), snapThumbs, ideaId });
  };

  /** Fetch thumbnail links for today's snapshots when they change, then update the popup. */
  const refreshSnapThumbs = (s: SyncState) => {
    const mine = s.today?.mySnapshot?.thumbPath ?? null;
    const theirs = s.today?.partnerSnapshot?.thumbPath ?? null;
    const key = `${mine}|${theirs}`;
    if (key === snapKey) return;
    snapKey = key;
    void sync.photoUrls([mine, theirs].filter((p): p is string => p !== null)).then((urls) => {
      if (snapKey !== key) return;
      snapThumbs = {
        mine: mine ? (urls[mine] ?? null) : null,
        theirs: theirs ? (urls[theirs] ?? null) : null,
      };
      void server.push({ t: 'vm:update', vm: vm() });
    });
  };

  const server = await serveBus(tauriTransport('popup'), async (req) => {
    switch (req.t) {
      case 'snapshot:get':
        return state ? { ok: true, data: vm() } : { ok: false, error: 'offline' };
      case 'question:submit': {
        const res = await sync.submitAnswer(req.body);
        if (res.ok) return { ok: true, data: { pending: res.value.pending } };
        return { ok: false, error: res.error.code === 'rate_limited' ? 'rate_limited' : 'failed' };
      }
      case 'question:draftGet':
        return { ok: true, data: await sync.getDraft(req.day) };
      case 'question:draftSet':
        await sync.saveDraft(req.day, req.body);
        return { ok: true, data: null };
      case 'ping:send': {
        const res = await sync.sendHeart();
        if (res.ok) return { ok: true, data: null };
        const code: BusErrorCode =
          res.error.code === 'offline' || res.error.code === 'rate_limited'
            ? res.error.code
            : 'failed';
        return { ok: false, error: code };
      }
      case 'bucket:shuffle':
        ideaId = pickIdea((state ?? sync.state).bucket, ideaId)?.id ?? null;
        void server.push({ t: 'vm:update', vm: vm() });
        return { ok: true, data: null };
      case 'notify:pause': {
        const me = sync.state.me;
        const kind = req.until === 'off' ? null : req.until;
        const res = await sync.saveNotify({
          prefs: {
            pausedUntil: pauseUntil(
              kind,
              me?.quietHours ?? DEFAULT_QUIET,
              me?.timezone ?? 'UTC',
              new Date(),
            ),
          },
        });
        return res.ok ? { ok: true, data: null } : { ok: false, error: 'failed' };
      }
      case 'window:openMain':
        await invoke('open_main', { route: req.route ?? null });
        return { ok: true, data: null };
      default:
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
    refreshSnapThumbs(s);
    void server.push({ t: 'vm:update', vm: vm() });
    refreshTray();
  });

  /** Quiet hours or a pause: no toasts and no chime (the tray still shows what's new). */
  const silent = () => {
    const me = sync.state.me;
    const now = new Date();
    return (
      inQuietHours(me?.quietHours ?? DEFAULT_QUIET, now, me?.timezone ?? 'UTC') ||
      isPaused({ ...DEFAULT_NOTIFY, ...me?.notifyPrefs }, now)
    );
  };

  // Incoming hearts: tray animation (unless turned off), and unless silent a toast and a
  // chime. A flurry within a minute becomes one "sent 5 hearts" toast.
  const burst = new HeartBurst((total, first) => {
    const me = sync.state.me;
    const prefs = { ...DEFAULT_NOTIFY, ...me?.notifyPrefs };
    if (silent()) return;
    if (prefs.heartToast) {
      try {
        sendNotification({
          title: t('app.name'),
          body: heartToastText(sync.state.partner, total, first),
        });
      } catch {
        /* notifications unavailable */
      }
    }
    if (prefs.heartSound && first) void playChime(prefs.chime, prefs.volume);
  });
  const offAnswers = sync.onPartnerAnswered(({ from, yourTurn }) => {
    const me = sync.state.me;
    const prefs = { ...DEFAULT_NOTIFY, ...me?.notifyPrefs };
    if (!prefs.answerToast || silent()) return;
    try {
      sendNotification({ title: t('app.name'), body: answerToastText(from, yourTurn) });
    } catch {
      /* notifications unavailable */
    }
  });
  const offSnaps = sync.onPartnerSnapped((from) => {
    const me = sync.state.me;
    const prefs = { ...DEFAULT_NOTIFY, ...me?.notifyPrefs };
    if (!prefs.snapToast || silent()) return;
    try {
      sendNotification({ title: t('app.name'), body: snapToastText(from) });
    } catch {
      /* notifications unavailable */
    }
  });
  const offHearts = sync.onHearts(({ count }) => {
    void server.push({ t: 'heart:in' });
    const prefs = { ...DEFAULT_NOTIFY, ...sync.state.me?.notifyPrefs };
    if (prefs.heartTray) void invoke('tray_set_state', { state: 'heart-incoming' });
    burst.arrive(count);
  });

  const offNav = await listen<string>('nav', (e) => {
    if (typeof e.payload === 'string') location.hash = routeHash(e.payload);
  });

  // The daily reminder: once a day at the chosen local time, if today's question is unanswered.
  let nudgedDay: string | null = null;
  const maybeNudge = (now: Date) => {
    const s = sync.state;
    const me = s.me;
    const prefs = { ...DEFAULT_NOTIFY, ...me?.notifyPrefs };
    if (!me || !prefs.nudgeAt || !s.today || s.today.myAnswer || s.pendingAnswer) return;
    if (nudgedDay === s.today.day || silent()) return;
    // Due when the next occurrence of the time is a day away, i.e. it just passed (≤ 5 min).
    const next = nextLocalTime(prefs.nudgeAt, me.timezone, now).getTime() - now.getTime();
    if (next < 86_400_000 - 5 * 60_000) return;
    nudgedDay = s.today.day;
    try {
      sendNotification({ title: t('app.name'), body: t('notify.nudgeToast') });
    } catch {
      /* notifications unavailable */
    }
  };

  // A long gap between ticks means the PC slept: refresh everything once it wakes.
  let lastTick = Date.now();
  const timer = setInterval(() => {
    const now = Date.now();
    if (now - lastTick > 90_000) void sync.resume();
    lastTick = now;
    refreshTray();
    maybeNudge(new Date(now));
  }, 30_000);

  return {
    stop() {
      clearInterval(timer);
      unsub();
      offHearts();
      offAnswers();
      offSnaps();
      offNav();
      server.stop();
    },
    setWeather(w) {
      weather = w;
      if (state) void server.push({ t: 'vm:update', vm: vm() });
    },
  };
}
