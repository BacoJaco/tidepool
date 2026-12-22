import { afterEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { DexieSyncCache, TidepoolDB } from '../cache/db.ts';
import { FakeDataSource, FakeServer } from '../datasource/fake.ts';
import { err } from '../errors/index.ts';
import { actionsToday } from '../hearts/hearts.ts';
import { SyncService, type SyncState } from './sync-service.ts';

const services: SyncService[] = [];
let dbN = 0;

async function device(server: FakeServer, name: string) {
  const ds = new FakeDataSource(server);
  const sync = new SyncService(ds, new DexieSyncCache(new TidepoolDB(`pokes-${++dbN}`)), {
    debounceMs: 5,
  });
  services.push(sync);
  await sync.start();
  await sync.signIn(`${name}@test.local`, `${name}-password`);
  await until(sync, (s) => s.status === 'ready');
  return { ds, sync };
}

function until(sync: SyncService, pred: (s: SyncState) => boolean): Promise<SyncState> {
  return new Promise((resolve) => {
    let unsub: (() => void) | undefined = undefined;
    unsub = sync.subscribe((s) => {
      if (pred(s)) {
        queueMicrotask(() => unsub?.());
        resolve(s);
      }
    });
  });
}

async function pair() {
  const server = new FakeServer();
  server.addUser('fish@test.local', 'fish-password');
  server.addUser('turtle@test.local', 'turtle-password');
  const fish = await device(server, 'fish');
  const turtle = await device(server, 'turtle');
  const created = await fish.sync.createSpace('UTC');
  if (!created.ok) throw new Error('createSpace failed');
  await turtle.sync.joinSpace(created.value.inviteCode);
  await until(fish.sync, (s) => s.space?.memberIds.length === 2);
  return { server, fish, turtle };
}

afterEach(() => {
  for (const s of services.splice(0)) s.stop();
});

describe('hits and kisses', () => {
  it('reach only the other person', async () => {
    const { fish, turtle } = await pair();
    expect((await fish.sync.sendPoke('hit')).ok).toBe(true);
    const got = await until(turtle.sync, (s) => s.pokes.length === 1);
    expect(got.pokes[0]?.kind).toBe('hit');
    await fish.sync.refreshAll();
    expect(fish.sync.state.pokes).toEqual([]);
  });

  it('count for both people, also once played', async () => {
    const { fish, turtle } = await pair();
    await fish.sync.sendPoke('hit');
    await fish.sync.sendPoke('kiss');
    expect(fish.sync.state.recentPokes).toHaveLength(2);
    const { pokes } = await until(turtle.sync, (s) => s.pokes.length === 2);
    await turtle.sync.markPokesSeen(pokes.map((p) => p.id));
    await turtle.sync.sendPoke('hit');
    for (const d of [fish, turtle]) {
      await d.sync.refreshAll();
      const s = d.sync.state;
      const today = actionsToday(s, s.session?.userId ?? '', new Date(), 'UTC');
      const mine = d === fish ? 'mine' : 'theirs';
      const theirs = d === fish ? 'theirs' : 'mine';
      expect(today.hit[mine]).toBe(1);
      expect(today.kiss[mine]).toBe(1);
      expect(today.hit[theirs]).toBe(1);
      expect(today.heart).toEqual({ mine: 0, theirs: 0 });
    }
  });

  it('wait for someone who is away, then play on one device only', async () => {
    const { server, fish, turtle } = await pair();
    turtle.sync.stop();
    for (const kind of ['hit', 'hit', 'kiss'] as const) await fish.sync.sendPoke(kind);
    const phone = await device(server, 'turtle');
    const laptop = await device(server, 'turtle');
    expect(phone.sync.state.pokes.map((p) => p.kind)).toEqual(['hit', 'hit', 'kiss']);
    await phone.sync.markPokesSeen(phone.sync.state.pokes.map((p) => p.id));
    expect(phone.sync.state.pokes).toEqual([]);
    await until(laptop.sync, (s) => s.pokes.length === 0);
  });

  it('never play twice when the server missed that they were seen', async () => {
    const { server, fish, turtle } = await pair();
    await fish.sync.sendPoke('kiss');
    const { pokes } = await until(turtle.sync, (s) => s.pokes.length === 1);
    const real = turtle.ds.markPokesSeen.bind(turtle.ds);
    turtle.ds.markPokesSeen = async () => err('offline');
    await turtle.sync.markPokesSeen(pokes.map((p) => p.id));
    turtle.ds.markPokesSeen = real;
    expect(server.pokes[0]?.seen).toBe(false);
    await turtle.sync.refreshAll();
    expect(turtle.sync.state.pokes).toEqual([]);
    // The refresh told the server again.
    expect(server.pokes[0]?.seen).toBe(true);
  });

  it('never hold up the rest of a refresh', async () => {
    const { fish } = await pair();
    fish.ds.listPokes = async () => err('forbidden');
    await fish.sync.refreshAll();
    expect(fish.sync.state.error).toBeNull();
    expect(fish.sync.state.status).toBe('ready');
  });

  it('stop at 60 in 10 minutes', async () => {
    const { fish } = await pair();
    for (let i = 0; i < 60; i++) await fish.sync.sendPoke('hit');
    const res = await fish.sync.sendPoke('hit');
    expect(res.ok ? null : res.error.code).toBe('rate_limited');
  });
});
