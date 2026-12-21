// Automatic updates (ADR-048): asks the GitHub releases page for a newer version, and installs it
// when you press the button. The updater only accepts files signed with the owner's key.
import { invoke } from '@tauri-apps/api/core';
import { check } from '@tauri-apps/plugin-updater';
import { writable, type Readable } from 'svelte/store';

export const FIRST_CHECK_MS = 15_000;
export const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const RESTARTED_KEY = 'tidepool.updateRestart';

export interface UpdateState {
  readonly status: 'idle' | 'checking' | 'current' | 'ready' | 'installing';
  /** The version waiting to be installed. */
  readonly version: string | null;
  readonly failed: 'check' | 'install' | null;
}

/** What the updater needs from the platform; tests pass fakes. */
export interface UpdatePlatform {
  check(): Promise<{ version: string; downloadAndInstall(): Promise<void> } | null>;
  showWindow(): Promise<void>;
  store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
}

const tauri = (): UpdatePlatform => ({
  check: () => check({ timeout: 30_000 }),
  showWindow: () => invoke('open_main', { route: null }),
  store: localStorage,
});

export class Updates implements Readable<UpdateState> {
  #state: UpdateState = { status: 'idle', version: null, failed: null };
  #store = writable(this.#state);
  #found: Awaited<ReturnType<UpdatePlatform['check']>> = null;
  #platform: UpdatePlatform;
  subscribe = this.#store.subscribe;

  constructor(platform: UpdatePlatform = tauri()) {
    this.#platform = platform;
  }

  /** Check soon after launch and every six hours. Returns the stop function. */
  start(): () => void {
    void this.#showAfterUpdate();
    const first = setTimeout(() => void this.check(), FIRST_CHECK_MS);
    const every = setInterval(() => void this.check(), CHECK_EVERY_MS);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }

  async check(): Promise<void> {
    const { status, version } = this.#state;
    if (status === 'checking' || status === 'installing') return;
    // A found update stays on screen while looking for an even newer one.
    if (!version) this.#set({ status: 'checking', version: null, failed: null });
    try {
      const found = await this.#platform.check();
      if (this.#state.status === 'installing') return;
      this.#found = found;
      this.#set({
        status: found ? 'ready' : 'current',
        version: found?.version ?? null,
        failed: null,
      });
    } catch {
      if (!version) this.#set({ status: 'idle', version: null, failed: 'check' });
    }
  }

  /** Download, check the signature and install. Windows then closes and reopens Tidepool. */
  async install(): Promise<void> {
    const found = this.#found;
    if (!found || this.#state.status === 'installing') return;
    this.#set({ status: 'installing', version: found.version, failed: null });
    this.#mark(true);
    try {
      await found.downloadAndInstall();
    } catch {
      this.#mark(false);
      this.#set({ status: 'ready', version: found.version, failed: 'install' });
    }
  }

  /** The app reopens the way it was started, which is tray-only after a login start. */
  async #showAfterUpdate(): Promise<void> {
    try {
      if (this.#platform.store.getItem(RESTARTED_KEY) !== '1') return;
      this.#mark(false);
      await this.#platform.showWindow();
    } catch {
      /* it's still in the tray */
    }
  }

  #mark(on: boolean) {
    try {
      if (on) this.#platform.store.setItem(RESTARTED_KEY, '1');
      else this.#platform.store.removeItem(RESTARTED_KEY);
    } catch {
      /* preference only */
    }
  }

  #set(next: UpdateState) {
    this.#state = next;
    this.#store.set(next);
  }
}
