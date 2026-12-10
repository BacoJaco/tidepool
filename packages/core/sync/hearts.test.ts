import { afterEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { DexieSyncCache, TidepoolDB } from '../cache/db.ts';
import { FakeDataSource, FakeServer } from '../datasource/fake.ts';
import type { ProfileInput } from '../datasource/types.ts';
import { SyncService, type IncomingHearts, type SyncState } from './sync-service.ts';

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

async function device(server: FakeServer, dbName = `hearts-${++dbN}`) {
  const sync = new SyncService(
    new FakeDataSource(server),
    new DexieSyncCache(new TidepoolDB(dbName)),
    {
      debounceMs: 5,
    },
  );
  services.push(sync);
  await sync.start();
  return sync;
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

/** Two paired people on one fake server. */
async function pair() {
  const server = new FakeServer();
  server.addUser('fish@test.local', 'fish-password');
  server.addUser('turtle@test.local', 'turtle-password');
  const fish = await device(server);
  const turtle = await device(server);
  await fish.signIn('fish@test.local', 'fish-password');
  await turtle.signIn('turtle@test.local', 'turtle-password');
  await until(fish, (s) => s.status === 'ready');
  await until(turtle, (s) => s.status === 'ready');
  await fish.saveProfile(profile('Fish', 'fish'));
  await turtle.saveProfile(profile('Turtle', 'turtle'));
  const created = await fish.createSpace('America/Los_Angeles');
  if (!created.ok) throw new Error('createSpace failed');
  await turtle.joinSpace(created.value.inviteCode);
  await until(fish, (s) => s.partner !== null);
  return { server, fish, turtle };
}

afterEach(() => {
  for (const s of services.splice(0)) s.stop();
});

describe('hearts', () => {
  it('counts both people in the tally and announces only the partner’s hearts', async () => {
    const { fish, turtle } = await pair();
    const heard: IncomingHearts[] = [];
    fish.onHearts((h) => heard.push(h));
    const sentByTurtle: IncomingHearts[] = [];
    turtle.onHearts((h) => sentByTurtle.push(h));

    expect((await turtle.sendHeart()).ok).toBe(true);
    expect((await turtle.sendHeart()).ok).toBe(true);
    expect((await fish.sendHeart()).ok).toBe(true);
    await until(fish, (s) => s.pings.length === 3);
    await until(turtle, (s) => s.pings.length === 3);

    expect(heard.reduce((n, h) => n + h.count, 0)).toBe(2);
    expect(heard[0]?.from?.displayName).toBe('Turtle');
    expect(sentByTurtle.reduce((n, h) => n + h.count, 0)).toBe(1);
  });

  it('never replays hearts that arrived before this device started', async () => {
    const { server, turtle } = await pair();
    await turtle.sendHeart();
    // A second device for Fish, starting after the heart was sent.
    const laptop = await device(server);
    const heard: IncomingHearts[] = [];
    laptop.onHearts((h) => heard.push(h));
    await laptop.signIn('fish@test.local', 'fish-password');
    await until(laptop, (s) => s.pings.length === 1);
    expect(heard).toEqual([]);

    await turtle.sendHeart();
    await until(laptop, (s) => s.pings.length === 2);
    expect(heard.reduce((n, h) => n + h.count, 0)).toBe(1);
  });

  it('stops at 30 hearts in 10 minutes', async () => {
    const { fish } = await pair();
    for (let i = 0; i < 30; i++) expect((await fish.sendHeart()).ok).toBe(true);
    const res = await fish.sendHeart();
    expect(res.ok ? null : res.error.code).toBe('rate_limited');
  });

  it('needs a partner', async () => {
    const server = new FakeServer();
    server.addUser('fish@test.local', 'fish-password');
    const fish = await device(server);
    await fish.signIn('fish@test.local', 'fish-password');
    await until(fish, (s) => s.status === 'ready');
    const res = await fish.sendHeart();
    expect(res.ok ? null : res.error.code).toBe('forbidden');
  });
});

describe('events', () => {
  it('creates, edits and deletes events shared by both people', async () => {
    const { fish, turtle } = await pair();
    const startsAt = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const made = await fish.saveEvent({ title: '  Visit  ', startsAt, kind: 'visit' });
    if (!made.ok) throw new Error('saveEvent failed');
    expect(made.value.title).toBe('Visit');

    const seen = await until(turtle, (s) => s.events.length === 1);
    expect(seen.events[0]?.kind).toBe('visit');

    await turtle.saveEvent({ title: 'Long visit', startsAt, kind: 'visit' }, made.value.id);
    await until(fish, (s) => s.events[0]?.title === 'Long visit');

    expect((await fish.saveEvent({ title: '', startsAt, kind: 'call' })).ok).toBe(false);

    await fish.deleteEvent(made.value.id);
    await until(turtle, (s) => s.events.length === 0);
  });
});
