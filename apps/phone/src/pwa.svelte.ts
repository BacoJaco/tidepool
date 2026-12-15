// The phone app's side of the service worker: registering it, offering "Reload" when a new
// version is ready, and turning phone notifications on and off.
import type { SyncService } from '@tidepool/core';

const VAPID = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '';
/** Per person on this phone: they turned notifications on (so we keep the subscription fresh). */
const optInKey = (userId: string) => `tidepool.push.${userId}`;

export type PushStatus =
  /** No service worker or Push API (dev build, old browser, or not configured). */
  | 'unsupported'
  /** iOS and Android only allow push from the installed app. */
  | 'install-first'
  | 'blocked'
  | 'off'
  | 'on';

function b64urlToBytes(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export class Pwa {
  /** A new version is installed and waiting for "Reload". */
  updateReady = $state(false);
  push: PushStatus = $state('unsupported');
  #registration: ServiceWorkerRegistration | null = null;
  #started: Promise<void> | null = null;

  constructor(
    private readonly sync: () => SyncService,
    private readonly onOpenTab: (tab: string) => void,
  ) {}

  get standalone(): boolean {
    return (
      matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  }

  start(): Promise<void> {
    this.#started ??= this.#start();
    return this.#started;
  }

  async #start(): Promise<void> {
    if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;
    // Signing out stops this phone's notifications, so the next person to sign in here doesn't
    // get the previous person's (works even if the subscription was saved in an earlier visit).
    this.sync().onBeforeSignOut(async () => {
      const sub = await this.#registration?.pushManager.getSubscription();
      if (!sub) return;
      await this.sync().deletePushSubscription(sub.endpoint);
      await sub.unsubscribe().catch(() => false);
    });
    navigator.serviceWorker.addEventListener('message', (e: MessageEvent) => {
      const data = e.data as { type?: string; tab?: string } | null;
      if (data?.type === 'open-tab' && data.tab) this.onOpenTab(data.tab);
      if (data?.type === 'push-changed') void this.resume();
    });
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      location.reload();
    });
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      this.#registration = reg;
      const watch = (w: ServiceWorker | null) => {
        w?.addEventListener('statechange', () => {
          // Only an update waits; the very first install just starts working.
          if (w.state === 'installed' && navigator.serviceWorker.controller)
            this.updateReady = true;
        });
      };
      if (reg.waiting && navigator.serviceWorker.controller) this.updateReady = true;
      reg.addEventListener('updatefound', () => watch(reg.installing));
    } catch {
      return;
    }
    await this.#refreshStatus();
  }

  /** Switch to the waiting version (the page reloads when it takes over). */
  applyUpdate(): void {
    this.#registration?.waiting?.postMessage('skip-waiting');
  }

  async #refreshStatus(userId = this.sync().state.session?.userId): Promise<void> {
    const reg = this.#registration;
    if (!reg || !('PushManager' in window) || !('Notification' in window) || !VAPID) {
      this.push = 'unsupported';
      return;
    }
    if (!this.standalone) {
      this.push = 'install-first';
      return;
    }
    if (Notification.permission === 'denied') {
      this.push = 'blocked';
      return;
    }
    const sub = await reg.pushManager.getSubscription();
    this.push =
      sub &&
      Notification.permission === 'granted' &&
      userId &&
      localStorage.getItem(optInKey(userId))
        ? 'on'
        : 'off';
  }

  async #subscribeAndSave(): Promise<boolean> {
    const reg = this.#registration;
    if (!reg) return false;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: b64urlToBytes(VAPID),
      }));
    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.['p256dh'] || !json.keys['auth']) return false;
    const res = await this.sync().savePushSubscription({
      endpoint: json.endpoint,
      p256dh: json.keys['p256dh'],
      auth: json.keys['auth'],
      userAgent: navigator.userAgent,
    });
    return res.ok;
  }

  /** Ask for permission (must run from a tap on iOS) and start receiving notifications. */
  async enable(): Promise<boolean> {
    const userId = this.sync().state.session?.userId;
    if (!userId || this.push === 'unsupported' || this.push === 'install-first') return false;
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      await this.#refreshStatus(userId);
      return false;
    }
    const ok = await this.#subscribeAndSave().catch(() => false);
    if (ok) localStorage.setItem(optInKey(userId), '1');
    await this.#refreshStatus(userId);
    return ok;
  }

  async disable(): Promise<void> {
    const userId = this.sync().state.session?.userId;
    const sub = await this.#registration?.pushManager.getSubscription();
    if (sub) {
      await this.sync().deletePushSubscription(sub.endpoint);
      await sub.unsubscribe().catch(() => false);
    }
    if (userId) localStorage.removeItem(optInKey(userId));
    await this.#refreshStatus(userId);
  }

  /**
   * On each start: if this person turned notifications on here, save the current subscription
   * again (the push service may have replaced it). Never asks for permission by itself.
   */
  async resume(): Promise<void> {
    // The app may be ready before the service worker is registered; wait for it.
    await this.start();
    const userId = this.sync().state.session?.userId;
    if (!userId || !this.#registration) return;
    if (localStorage.getItem(optInKey(userId)) && Notification.permission === 'granted') {
      try {
        await this.#subscribeAndSave();
      } catch {
        /* try again next start */
      }
    }
    await this.#refreshStatus(userId);
  }
}
