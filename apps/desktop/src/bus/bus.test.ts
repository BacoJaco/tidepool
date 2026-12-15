import { describe, expect, it, vi } from 'vitest';
import type { Profile, SyncState } from '@tidepool/core';
import { connectBus, parseRequest, serveBus, type Transport } from './bus.ts';
import type { BusEvent } from './protocol.ts';
import { popupViewModel } from './view-model.ts';

/** Two ends of an in-memory channel. Delivery is async, like real events. */
function pair(): [Transport, Transport] {
  const subs = {
    a: new Map<string, Set<(p: unknown) => void>>(),
    b: new Map<string, Set<(p: unknown) => void>>(),
  };
  const end = (me: 'a' | 'b', other: 'a' | 'b'): Transport => ({
    send: async (event, payload) => {
      const copy: unknown = JSON.parse(JSON.stringify(payload));
      queueMicrotask(() => subs[other].get(event)?.forEach((fn) => fn(copy)));
    },
    on: async (event, fn) => {
      const set = subs[me].get(event) ?? new Set();
      set.add(fn);
      subs[me].set(event, set);
      return () => set.delete(fn);
    },
  });
  return [end('a', 'b'), end('b', 'a')];
}

describe('message bus', () => {
  it('answers requests from the popup', async () => {
    const [host, popup] = pair();
    await serveBus(host, async (req) => ({ ok: true, data: req.t }));
    const bus = await connectBus(popup, () => {});
    expect(await bus.request({ t: 'snapshot:get' })).toEqual({ ok: true, data: 'snapshot:get' });
  });

  it('reports offline when the host does not answer in time', async () => {
    vi.useFakeTimers();
    const [, popup] = pair();
    const bus = await connectBus(popup, () => {}, { timeoutMs: 5000 });
    const res = bus.request({ t: 'snapshot:get' });
    await vi.advanceTimersByTimeAsync(5000);
    expect(await res).toEqual({ ok: false, error: 'offline' });
    vi.useRealTimers();
  });

  it('rejects malformed requests without calling the handler', async () => {
    const [host, popup] = pair();
    const handler = vi.fn(async () => ({ ok: true as const, data: null }));
    await serveBus(host, handler);
    const bus = await connectBus(popup, () => {});
    const res = await bus.request({ t: 'window:openMain', route: '../../etc' });
    expect(res).toEqual({ ok: false, error: 'bad_request' });
    expect(handler).not.toHaveBeenCalled();
  });

  it('turns a handler crash into an error reply', async () => {
    const [host, popup] = pair();
    await serveBus(host, () => Promise.reject(new Error('boom')));
    const bus = await connectBus(popup, () => {});
    expect(await bus.request({ t: 'ping:send' })).toEqual({ ok: false, error: 'failed' });
  });

  it('delivers pushed events and ignores junk', async () => {
    const [host, popup] = pair();
    const got: BusEvent[] = [];
    const server = await serveBus(host, async () => ({ ok: true, data: null }));
    await connectBus(popup, (e) => got.push(e));
    await server.push({ t: 'toast', kind: 'ok', msg: 'hi' });
    await host.send('bus:evt', { t: 'rm -rf' });
    await new Promise((r) => setTimeout(r, 0));
    expect(got).toEqual([{ t: 'toast', kind: 'ok', msg: 'hi' }]);
  });
});

describe('parseRequest', () => {
  it('accepts known shapes and strips nothing it needs', () => {
    expect(parseRequest({ t: 'window:openMain', route: 'settings', requestId: '1' })).toEqual({
      t: 'window:openMain',
      route: 'settings',
      requestId: '1',
    });
    expect(parseRequest({ t: 'question:submit', body: 'hi', requestId: '2', extra: 1 })).toEqual({
      t: 'question:submit',
      body: 'hi',
      requestId: '2',
    });
  });

  it('rejects unknown types, missing ids and oversized bodies', () => {
    expect(parseRequest({ t: 'nope', requestId: '1' })).toBeNull();
    expect(parseRequest({ t: 'snapshot:get' })).toBeNull();
    expect(
      parseRequest({ t: 'question:submit', body: 'x'.repeat(2001), requestId: '1' }),
    ).toBeNull();
    expect(parseRequest(null)).toBeNull();
  });

  it('accepts draft requests only for a real day', () => {
    expect(parseRequest({ t: 'question:draftGet', day: '2026-12-11', requestId: '1' })).toEqual({
      t: 'question:draftGet',
      day: '2026-12-11',
      requestId: '1',
    });
    expect(
      parseRequest({ t: 'question:draftSet', day: '2026-12-11', body: 'hm', requestId: '2' }),
    ).toEqual({ t: 'question:draftSet', day: '2026-12-11', body: 'hm', requestId: '2' });
    expect(parseRequest({ t: 'question:draftGet', day: '../etc', requestId: '1' })).toBeNull();
    expect(parseRequest({ t: 'notify:pause', until: 'hour', requestId: '3' })).toEqual({
      t: 'notify:pause',
      until: 'hour',
      requestId: '3',
    });
    expect(parseRequest({ t: 'notify:pause', until: 'forever', requestId: '3' })).toBeNull();
    expect(
      parseRequest({ t: 'question:draftSet', day: '2026-12-11', body: 7, requestId: '1' }),
    ).toBeNull();
  });
});

describe('popupViewModel', () => {
  const me = { userId: 'a', displayName: 'A' } as Profile;
  const partner = { userId: 'b', displayName: 'B' } as Profile;
  const base: SyncState = {
    status: 'ready',
    session: { userId: 'a', email: 'secret@example.com' } as SyncState['session'],
    me,
    partner,
    space: null,
    realtime: 'connected',
    offline: false,
    lastSyncAt: null,
    error: null,
    pings: [],
    events: [],
    today: null,
    history: [],
    pendingAnswer: null,
    snapshots: [],
    scrapbook: [],
    uploads: [],
    bucket: [],
    pendingBucket: [],
  };

  it('never carries the session or email', () => {
    const vm = popupViewModel(base);
    expect(vm).toEqual({
      status: 'ready',
      offline: false,
      me,
      partner,
      hearts: { mine: 0, theirs: 0 },
      next: null,
      weather: { me: null, partner: null },
      question: null,
      snap: null,
      idea: null,
      paused: false,
    });
    expect(JSON.stringify(vm)).not.toContain('secret@example.com');
  });

  it('says when notifications are paused', () => {
    const now = new Date('2026-12-14T20:00:00Z');
    const pausedMe = { ...me, notifyPrefs: { pausedUntil: '2026-12-14T21:00:00Z' } } as Profile;
    const extras = { now, weather: { me: null, partner: null } };
    expect(popupViewModel({ ...base, me: pausedMe }, extras).paused).toBe(true);
    expect(
      popupViewModel(
        { ...base, me: pausedMe },
        { ...extras, now: new Date('2026-12-14T22:00:00Z') },
      ).paused,
    ).toBe(false);
  });

  it('shows the picked bucket-list idea only while it is open', () => {
    const item = {
      id: 'i1',
      createdBy: 'b',
      title: 'Stargazing',
      note: 'private-ish note',
      category: 'someday' as const,
      done: false,
      doneAt: null,
      doneBy: null,
      scrapbookEntryId: null,
      sort: 0,
      createdAt: '2026-12-01T00:00:00Z',
      clientId: null,
    };
    const extras = { now: new Date(), weather: { me: null, partner: null }, ideaId: 'i1' };
    const vm = popupViewModel({ ...base, bucket: [item] }, extras);
    expect(vm.idea).toEqual({ title: 'Stargazing' });
    expect(popupViewModel({ ...base, bucket: [{ ...item, done: true }] }, extras).idea).toBeNull();
    expect(popupViewModel({ ...base, partner: null, bucket: [item] }, extras).idea).toBeNull();
  });

  it('adds today’s hearts, the next plan and the weather', () => {
    const now = new Date('2026-12-10T20:00:00Z');
    const ping = (createdBy: string, createdAt: string) => ({
      id: createdAt,
      createdBy,
      createdAt,
    });
    const vm = popupViewModel(
      {
        ...base,
        me: { ...me, timezone: 'UTC' },
        pings: [
          ping('a', '2026-12-10T10:00:00Z'),
          ping('b', '2026-12-10T11:00:00Z'),
          ping('b', '2026-12-09T11:00:00Z'),
        ],
        events: [
          {
            id: 'e1',
            createdBy: 'a',
            title: 'Visit',
            startsAt: '2026-12-20T00:00:00Z',
            kind: 'visit',
          },
          {
            id: 'e0',
            createdBy: 'a',
            title: 'Old',
            startsAt: '2026-12-01T00:00:00Z',
            kind: 'call',
          },
        ],
      },
      {
        now,
        weather: { me: null, partner: { tempC: 3, condition: 'snow', isDay: true, fetchedAt: 1 } },
      },
    );
    expect(vm.hearts).toEqual({ mine: 1, theirs: 1 });
    expect(vm.next).toEqual({ title: 'Visit', startsAt: '2026-12-20T00:00:00Z' });
    expect(vm.weather.partner?.condition).toBe('snow');
    // Nothing of that before pairing.
    expect(
      popupViewModel({ ...base, partner: null }, { now, weather: vm.weather }).weather,
    ).toEqual({
      me: null,
      partner: null,
    });
  });

  it('says why the scene is empty', () => {
    expect(popupViewModel({ ...base, partner: null }).status).toBe('unpaired');
    expect(popupViewModel({ ...base, status: 'signedOut', session: null }).status).toBe(
      'signedOut',
    );
    expect(popupViewModel({ ...base, status: 'unavailable' }).offline).toBe(true);
  });
});
