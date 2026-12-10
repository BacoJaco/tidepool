import { enable } from '@tauri-apps/plugin-autostart';

const KEY = 'tidepool.autostartSet';

/**
 * Start with Windows is on by default: switch it on once, on the first run of an installed
 * build. After that the Settings toggle is the only thing that changes it. Dev builds skip
 * this so the dev binary is never registered to run at login.
 */
export async function enableAutostartOnce(
  store: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
  turnOn: () => Promise<void> = enable,
  production: boolean = import.meta.env.PROD,
): Promise<void> {
  if (!production) return;
  try {
    if (store.getItem(KEY) === '1') return;
    await turnOn();
    store.setItem(KEY, '1');
  } catch {
    // Try again next launch.
  }
}
