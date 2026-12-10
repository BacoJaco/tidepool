import { emitTo, listen } from '@tauri-apps/api/event';
import type { Transport } from './bus.ts';

/** The bus over Tauri events, addressed to one other window by its label. */
export function tauriTransport(to: 'host' | 'popup'): Transport {
  return {
    send: (event, payload) => emitTo(to, event, payload),
    on: (event, fn) => listen(event, (e) => fn(e.payload)),
  };
}
