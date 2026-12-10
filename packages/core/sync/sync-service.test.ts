import { afterEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { DexieSyncCache, TidepoolDB } from '../cache/db.ts';
import { FakeDataSource, FakeServer } from '../datasource/fake.ts';
import type { ProfileInput } from '../datasource/types.ts';
import { SyncService, type SyncState } from './sync-service.ts';

const profile = (name: string, avatarId: string): ProfileInput => ({
  displayName: name,
  avatarId,
  timezone: 'America/Los_Angeles',
  cityLabel: null,
  lat: null,
  lon: null,
  sleepStart: null,
  sleepEnd: null,
  tempUnit: 'F',
});

const services: SyncService[] = [];
let dbN = 0;

async function device(server: FakeServer) {
  const ds = new FakeDataSource(server);
  const db = new TidepoolDB(`test-${++dbN}`);
  const sync = new SyncService(ds, new DexieSyncCache(db), { debounceMs: 5 });
  services.push(sync);
  await sync.start();
  return { ds, db, sync };
}

/** Resolve once the state matches. */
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

afterEach(() => {
  for (const s of services.splice(0)) s.stop();
});

describe('SyncService', () => {
  it('starts signed out', async () => {
    const { sync } = await device(new FakeServer());
    expect(sync.state.status).toBe('signedOut');
  });

  it('pairs two people end to end and picks up the partner via realtime', async () => {
    const server = new FakeServer();
    server.addUser('fish@test.local', 'fish-password');
    server.addUser('turtle@test.local', 'turtle-password');
    const fish = await device(server);
    const turtle = await device(server);

    expect((await fish.sync.signIn('fish@test.local', 'fish-password')).ok).toBe(true);
    await until(fish.sync, (s) => s.status === 'ready');
    expect(fish.sync.state.me).toBeNull();

    await fish.sync.saveProfile(profile('Fish', 'fish'));
    expect(fish.sync.state.me?.displayName).toBe('Fish');

    const created = await fish.sync.createSpace('America/Los_Angeles');
    if (!created.ok) throw new Error('createSpace failed');
    expect(fish.sync.state.space?.memberIds).toHaveLength(1);

    await turtle.sync.signIn('turtle@test.local', 'turtle-password');
    await until(turtle.sync, (s) => s.status === 'ready');
    await turtle.sync.saveProfile(profile('Turtle', 'turtle'));
    const joined = await turtle.sync.joinSpace(created.value.inviteCode.toLowerCase());
    expect(joined.ok).toBe(true);
    expect(turtle.sync.state.partner?.displayName).toBe('Fish');

    // Fish learns about the join from the change signal, without doing anything.
    const s = await until(fish.sync, (st) => st.partner !== null);
    expect(s.partner?.displayName).toBe('Turtle');
    expect(s.realtime).toBe('connected');
  });

  it('shares the fish ball setting with the partner and keeps it across profile saves', async () => {
    const server = new FakeServer();
    server.addUser('fish@test.local', 'fish-password');
    server.addUser('turtle@test.local', 'turtle-password');
    const fish = await device(server);
    const turtle = await device(server);
    await fish.sync.signIn('fish@test.local', 'fish-password');
    await until(fish.sync, (s) => s.status === 'ready');
    await fish.sync.saveProfile(profile('Fish', 'fish'));
    expect(fish.sync.state.me?.theme?.fishBall).toBe(false);
    const created = await fish.sync.createSpace('UTC');
    if (!created.ok) throw new Error('createSpace failed');
    await turtle.sync.signIn('turtle@test.local', 'turtle-password');
    await until(turtle.sync, (s) => s.status === 'ready');
    await turtle.sync.saveProfile(profile('Turtle', 'turtle'));
    await turtle.sync.joinSpace(created.value.inviteCode);

    expect((await fish.sync.saveTheme({ fishBall: true })).ok).toBe(true);
    expect(fish.sync.state.me?.theme?.fishBall).toBe(true);
    // Saving the profile form (which sends no theme) leaves the ball on.
    await fish.sync.saveProfile(profile('Fishy', 'fish'));
    expect(fish.sync.state.me?.theme?.fishBall).toBe(true);

    const s = await until(turtle.sync, (st) => st.partner?.theme?.fishBall === true);
    expect(s.partner?.displayName).toBe('Fishy');
  });

  it('rejects a wrong invite code with a friendly reason', async () => {
    const server = new FakeServer();
    server.addUser('crab@test.local', 'crab-password');
    const crab = await device(server);
    await crab.sync.signIn('crab@test.local', 'crab-password');
    const res = await crab.sync.joinSpace('NOPE1234');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.reason).toBe('invalid_code');
      expect(res.error.message).not.toMatch(/^reason\./);
    }
  });

  it('serves cached data first, and wipes the cache on sign-out', async () => {
    const server = new FakeServer();
    server.addUser('fish@test.local', 'fish-password');
    const a = await device(server);
    await a.sync.signIn('fish@test.local', 'fish-password');
    await until(a.sync, (s) => s.status === 'ready');
    await a.sync.saveProfile(profile('Fish', 'fish'));

    const cache = new DexieSyncCache(a.db);
    expect((await cache.loadSnapshot())?.me?.displayName).toBe('Fish');

    await a.sync.signOut();
    expect(a.sync.state.status).toBe('signedOut');
    expect(await cache.loadSnapshot()).toBeNull();
  });

  it('leaving dissolves the space for the partner; deleting signs out', async () => {
    const server = new FakeServer();
    server.addUser('fish@test.local', 'fish-password');
    server.addUser('turtle@test.local', 'turtle-password');
    const fish = await device(server);
    const turtle = await device(server);
    await fish.sync.signIn('fish@test.local', 'fish-password');
    await until(fish.sync, (s) => s.status === 'ready');
    const created = await fish.sync.createSpace('UTC');
    if (!created.ok) throw new Error('createSpace failed');
    await turtle.sync.signIn('turtle@test.local', 'turtle-password');
    await until(turtle.sync, (s) => s.status === 'ready');
    await turtle.sync.joinSpace(created.value.inviteCode);

    await turtle.sync.leaveSpace(false);
    expect(turtle.sync.state.space).toBeNull();
    const s = await until(fish.sync, (st) => st.space?.status === 'dissolved');
    expect(s.space?.memberIds).toEqual([fish.sync.state.session?.userId]);

    expect((await fish.sync.deleteAccount()).ok).toBe(true);
    expect(fish.sync.state.status).toBe('signedOut');
  });

  it('reports unavailable when the server is unreachable and nothing is cached', async () => {
    const server = new FakeServer();
    server.addUser('fish@test.local', 'fish-password');
    const ds = new FakeDataSource(server);
    ds.listProfiles = async () => ({
      ok: false,
      error: { code: 'offline', message: 'offline' },
    });
    const sync = new SyncService(ds, new DexieSyncCache(new TidepoolDB(`test-${++dbN}`)));
    services.push(sync);
    await sync.start();
    await sync.signIn('fish@test.local', 'fish-password');
    const s = await until(sync, (st) => st.status === 'unavailable');
    expect(s.offline).toBe(true);
  });
});
