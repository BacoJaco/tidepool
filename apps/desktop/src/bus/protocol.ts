// Typed host <-> popup message bus (§6.3). The popup is a thin view: it never holds a session or
// talks to the server; it asks the host window for everything through these messages.

import type { Profile } from '@tidepool/core';

export type BusRequest =
  | { t: 'snapshot:get' }
  | { t: 'question:submit'; body: string }
  | { t: 'ping:send' }
  | { t: 'bucket:shuffle' }
  | { t: 'window:openMain'; route?: string };

/** Who is on screen. Profiles only: never a session, token or email. */
export interface PopupViewModel {
  readonly status: 'loading' | 'signedOut' | 'unpaired' | 'ready';
  readonly offline: boolean;
  readonly me: Profile | null;
  readonly partner: Profile | null;
}

export type BusEvent =
  { t: 'vm:update'; vm: PopupViewModel } | { t: 'toast'; kind: 'ok' | 'error'; msg: string };

export type BusEnvelope<T> = T & { requestId: string };

export type BusResponse =
  | { requestId: string; ok: true; data: unknown }
  | { requestId: string; ok: false; error: BusErrorCode };

export type BusErrorCode = 'offline' | 'bad_request' | 'unsupported' | 'failed';

export const BUS_TIMEOUT_MS = 5_000;

/** Event names on the Tauri event bus. */
export const BUS = {
  request: 'bus:req',
  response: 'bus:res',
  event: 'bus:evt',
} as const;
