// Typed host <-> popup message bus (§6.3). Transport is implemented in phase 3.

export type BusRequest =
  | { t: 'snapshot:get' }
  | { t: 'question:submit'; body: string }
  | { t: 'ping:send' }
  | { t: 'bucket:shuffle' }
  | { t: 'window:openMain'; route?: string };

/** Filled in as features land; must never contain secrets or session data. */
export type PopupViewModel = Record<string, never>;

export type BusEvent =
  { t: 'vm:update'; vm: PopupViewModel } | { t: 'toast'; kind: 'ok' | 'error'; msg: string };

export type BusEnvelope<T> = T & { requestId: string };

export const BUS_TIMEOUT_MS = 5_000;
