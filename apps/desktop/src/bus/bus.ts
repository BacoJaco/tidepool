// Request/response and push events between the host window and the popup. The transport is
// passed in, so the logic runs the same over Tauri events and in unit tests.

import {
  BUS,
  BUS_TIMEOUT_MS,
  type BusEnvelope,
  type BusErrorCode,
  type BusEvent,
  type BusRequest,
  type BusResponse,
} from './protocol.ts';

export interface Transport {
  /** Send a payload to the other window under an event name. */
  send(event: string, payload: unknown): Promise<void>;
  /** Receive payloads for an event name. Returns an unsubscribe function. */
  on(event: string, fn: (payload: unknown) => void): Promise<() => void>;
}

export type BusResult<T = unknown> = { ok: true; data: T } | { ok: false; error: BusErrorCode };

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Check a request from the popup before acting on it. Unknown shapes are rejected. */
export function parseRequest(raw: unknown): BusEnvelope<BusRequest> | null {
  if (!isObj(raw) || typeof raw['requestId'] !== 'string' || raw['requestId'].length > 64)
    return null;
  const requestId = raw['requestId'];
  switch (raw['t']) {
    case 'snapshot:get':
    case 'ping:send':
    case 'bucket:shuffle':
      return { t: raw['t'], requestId };
    case 'question:submit': {
      const body = raw['body'];
      if (typeof body !== 'string' || body.length > 2000) return null;
      return { t: 'question:submit', body, requestId };
    }
    case 'question:draftGet':
    case 'question:draftSet': {
      const day = raw['day'];
      if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
      if (raw['t'] === 'question:draftGet') return { t: 'question:draftGet', day, requestId };
      const body = raw['body'];
      if (typeof body !== 'string' || body.length > 2000) return null;
      return { t: 'question:draftSet', day, body, requestId };
    }
    case 'notify:pause': {
      const until = raw['until'];
      if (until !== 'hour' && until !== 'tomorrow' && until !== 'off') return null;
      return { t: 'notify:pause', until, requestId };
    }
    case 'window:openMain': {
      const route = raw['route'];
      if (route === undefined) return { t: 'window:openMain', requestId };
      if (typeof route !== 'string' || !/^[a-z-]+(\/[a-z-]+)*$/.test(route) || route.length > 40)
        return null;
      return { t: 'window:openMain', route, requestId };
    }
    default:
      return null;
  }
}

export type Handler = (req: BusRequest) => Promise<BusResult>;

/** Host side: answer popup requests and push events to it. */
export async function serveBus(transport: Transport, handle: Handler) {
  const off = await transport.on(BUS.request, (raw) => {
    const req = parseRequest(raw);
    const requestId = isObj(raw) && typeof raw['requestId'] === 'string' ? raw['requestId'] : '';
    const reply = (res: BusResult) => {
      const msg: BusResponse = res.ok
        ? { requestId, ok: true, data: res.data }
        : { requestId, ok: false, error: res.error };
      void transport.send(BUS.response, msg);
    };
    if (!req) return reply({ ok: false, error: 'bad_request' });
    const { requestId: _id, ...body } = req;
    void _id;
    handle(body as BusRequest).then(reply, () => reply({ ok: false, error: 'failed' }));
  });
  return {
    push: (e: BusEvent) => transport.send(BUS.event, e),
    stop: off,
  };
}

/** Popup side: send requests (time out after 5 s as "offline") and receive pushed events. */
export async function connectBus(
  transport: Transport,
  onEvent: (e: BusEvent) => void,
  opts: { timeoutMs?: number; newId?: () => string } = {},
) {
  const timeoutMs = opts.timeoutMs ?? BUS_TIMEOUT_MS;
  const newId = opts.newId ?? (() => crypto.randomUUID());
  const pending = new Map<string, (r: BusResult) => void>();
  const offRes = await transport.on(BUS.response, (raw) => {
    if (!isObj(raw) || typeof raw['requestId'] !== 'string') return;
    const done = pending.get(raw['requestId']);
    if (!done) return;
    pending.delete(raw['requestId']);
    done(
      raw['ok'] === true
        ? { ok: true, data: raw['data'] }
        : { ok: false, error: (raw['error'] as BusErrorCode) ?? 'failed' },
    );
  });
  const offEvt = await transport.on(BUS.event, (raw) => {
    if (isObj(raw) && (raw['t'] === 'vm:update' || raw['t'] === 'toast')) onEvent(raw as BusEvent);
  });
  return {
    request<T = unknown>(req: BusRequest): Promise<BusResult<T>> {
      const requestId = newId();
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          pending.delete(requestId);
          resolve({ ok: false, error: 'offline' });
        }, timeoutMs);
        pending.set(requestId, (r) => {
          clearTimeout(timer);
          resolve(r as BusResult<T>);
        });
        transport.send(BUS.request, { ...req, requestId }).catch(() => {
          clearTimeout(timer);
          pending.delete(requestId);
          resolve({ ok: false, error: 'offline' });
        });
      });
    },
    stop() {
      offRes();
      offEvt();
    },
  };
}
