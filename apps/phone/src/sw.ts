// The phone app's service worker (built to /sw.js, production only).
//
// - Offline: keeps a versioned copy of the app shell. Pages load from the network when
//   possible and fall back to the copy; hashed assets come from the copy first. Server data
//   (Supabase) is never touched here; the app's own cache handles it.
// - Updates: a new version waits until the app asks it to take over (the app shows "Reload"),
//   so nothing is swapped out mid-upload.
// - Push: shows the content-free message from the notify function; tapping it opens the right
//   tab.
//
// Must not import anything: it's built as one standalone file.

/** Filled in at build time: the built files to keep offline, and a version for the cache name. */
declare const __PRECACHE__: string[];
declare const __SW_VERSION__: string;

interface ExtendableEvent extends Event {
  waitUntil(p: Promise<unknown>): void;
}
interface FetchEvent extends ExtendableEvent {
  readonly request: Request;
  respondWith(r: Response | Promise<Response>): void;
}
interface PushEvent extends ExtendableEvent {
  readonly data: { json(): unknown } | null;
}
interface NotificationEvent extends ExtendableEvent {
  readonly notification: Notification;
}
interface SubscriptionChangeEvent extends ExtendableEvent {
  readonly oldSubscription?: PushSubscription | null;
}
interface MessageEvt extends ExtendableEvent {
  readonly data: unknown;
}
interface WindowClient {
  readonly url: string;
  focus(): Promise<unknown>;
  postMessage(message: unknown): void;
}
interface Worker {
  readonly registration: ServiceWorkerRegistration;
  readonly clients: {
    matchAll(o: { type: 'window'; includeUncontrolled: boolean }): Promise<WindowClient[]>;
    openWindow(url: string): Promise<unknown>;
    claim(): Promise<void>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', cb: (e: ExtendableEvent) => void): void;
  addEventListener(type: 'fetch', cb: (e: FetchEvent) => void): void;
  addEventListener(type: 'push', cb: (e: PushEvent) => void): void;
  addEventListener(type: 'notificationclick', cb: (e: NotificationEvent) => void): void;
  addEventListener(type: 'pushsubscriptionchange', cb: (e: SubscriptionChangeEvent) => void): void;
  addEventListener(type: 'message', cb: (e: MessageEvt) => void): void;
  readonly location: Location;
}

const sw = self as unknown as Worker;
const SHELL = `shell-${__SW_VERSION__}`;

sw.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/', ...__PRECACHE__])));
});

sw.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      // Only old app shells; the app's photo cache lives under other names.
      for (const key of await caches.keys())
        if (key.startsWith('shell-') && key !== SHELL) await caches.delete(key);
      await sw.clients.claim();
    })(),
  );
});

sw.addEventListener('message', (e) => {
  if (e.data === 'skip-waiting') void sw.skipWaiting();
});

sw.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== sw.location.origin) return;
  if (req.mode === 'navigate') {
    // Network first, so a fresh deploy is picked up; the copy when offline.
    e.respondWith(
      fetch(req).catch(
        async () =>
          (await caches.match('/', { cacheName: SHELL, ignoreVary: true })) ?? Response.error(),
      ),
    );
    return;
  }
  if (url.pathname.startsWith('/assets/')) {
    // Hashed file names never change content: the copy first.
    e.respondWith(
      caches.match(req, { cacheName: SHELL, ignoreVary: true }).then((hit) => hit ?? fetch(req)),
    );
  }
});

interface PushMessage {
  title?: unknown;
  body?: unknown;
  tag?: unknown;
  tab?: unknown;
}

sw.addEventListener('push', (e) => {
  let msg: PushMessage = {};
  try {
    msg = (e.data?.json() ?? {}) as PushMessage;
  } catch {
    /* not JSON: show the generic text */
  }
  const title = typeof msg.title === 'string' ? msg.title : 'Tidepool';
  const body = typeof msg.body === 'string' ? msg.body : '';
  const tag = typeof msg.tag === 'string' ? msg.tag : 'tidepool';
  // Memories and finished plans have their own sections; the app understands every other name
  // the server sends.
  const tab =
    tag === 'memory'
      ? 'us'
      : tag === 'bucket'
        ? 'next'
        : typeof msg.tab === 'string'
          ? msg.tab
          : 'home';
  // `renotify` is newer than the DOM types here.
  const options = {
    body,
    tag,
    renotify: true,
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    data: { tab },
  } as NotificationOptions;
  e.waitUntil(sw.registration.showNotification(title, options));
});

sw.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const data = e.notification.data as { tab?: string } | null;
  const tab = data?.tab ?? 'home';
  e.waitUntil(
    (async () => {
      const open = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const client = open[0];
      if (client) {
        await client.focus();
        client.postMessage({ type: 'open-tab', tab });
      } else {
        await sw.clients.openWindow(`/?tab=${encodeURIComponent(tab)}`);
      }
    })(),
  );
});

// The push service replaced the subscription: subscribe again with the same key. The app saves
// the new one the next time it opens.
sw.addEventListener('pushsubscriptionchange', (e) => {
  const key = e.oldSubscription?.options.applicationServerKey;
  if (!key) return;
  e.waitUntil(
    sw.registration.pushManager
      .subscribe({ userVisibleOnly: true, applicationServerKey: key })
      .then(async () => {
        for (const c of await sw.clients.matchAll({ type: 'window', includeUncontrolled: true }))
          c.postMessage({ type: 'push-changed' });
      })
      .catch(() => undefined),
  );
});
