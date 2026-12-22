import { afterEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { DexieOutboxStore, DexieSyncCache, TidepoolDB } from '../cache/db.ts';
import { FakeDataSource, FakeServer } from '../datasource/fake.ts';
import type { DataSource, ProfileInput } from '../datasource/types.ts';
import { err } from '../errors/index.ts';
import { Outbox } from '../outbox/outbox.ts';
import { comingUp, ideas } from '../bucket/bucket.ts';
import { bucketOutboxHandler, SyncService, type SyncState } from './sync-service.ts';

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

/** A device; `setOffline(true)` makes adding an item fail as if the network were down. */
async function device(server: FakeServer) {
  const real = new FakeDataSource(server);
  let down = false;
  const ds = new Proxy(real, {
    get(target, prop, receiver) {
      if (prop === 'addBucketItem' && down) return async () => err('offline');
      const v = Reflect.get(target, prop, receiver);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  }) as DataSource;
  const db = new TidepoolDB(`bucket-${++dbN}`);
  const outbox = new Outbox(new DexieOutboxStore(db), { bucket: bucketOutboxHandler(ds) });
  const sync = new SyncService(ds, new DexieSyncCache(db), { debounceMs: 5, outbox });
  services.push(sync);
  await sync.start();
  return { sync, outbox, setOffline: (v: boolean) => (down = v) };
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
  const fish = await device(server);
  const turtle = await device(server);
  await fish.sync.signIn('fish@test.local', 'fish-password');
  await turtle.sync.signIn('turtle@test.local', 'turtle-password');
  await until(fish.sync, (s) => s.status === 'ready');
  await until(turtle.sync, (s) => s.status === 'ready');
  await fish.sync.saveProfile(profile('Fish', 'fish'));
  await turtle.sync.saveProfile(profile('Turtle', 'turtle'));
  const created = await fish.sync.createSpace('America/Los_Angeles');
  if (!created.ok) throw new Error('createSpace failed');
  await turtle.sync.joinSpace(created.value.inviteCode);
  await until(fish.sync, (s) => s.partner !== null);
  return { server, fish, turtle };
}

const titles = (s: SyncState) => ideas(s.bucket).map((b) => b.title);

afterEach(() => {
  for (const s of services.splice(0)) s.stop();
});

describe('bucket list', () => {
  it('adds ideas on top and shares them', async () => {
    const { fish, turtle } = await pair();
    await fish.sync.addBucketItem({ title: 'Ice skating', note: '', dueAt: null });
    await fish.sync.addBucketItem({ title: '  Picnic ', note: '', dueAt: null });
    expect(titles(fish.sync.state)).toEqual(['Picnic', 'Ice skating']);
    const s = await until(turtle.sync, (x) => x.bucket.length === 2);
    expect(titles(s)).toEqual(['Picnic', 'Ice skating']);
  });

  it('refuses empty or long titles', async () => {
    const { fish } = await pair();
    const empty = await fish.sync.addBucketItem({ title: ' ', note: '', dueAt: null });
    const long = await fish.sync.addBucketItem({
      title: 'x'.repeat(121),
      note: '',
      dueAt: null,
    });
    expect(empty.ok || long.ok).toBe(false);
  });

  it('reorders, and the partner sees it', async () => {
    const { fish, turtle } = await pair();
    for (const title of ['C', 'B', 'A'])
      await fish.sync.addBucketItem({ title, note: '', dueAt: null });
    const [, , c] = ideas(fish.sync.state.bucket);
    // C to the top.
    await fish.sync.moveBucketItem(c!.id, 0);
    expect(titles(fish.sync.state)).toEqual(['C', 'A', 'B']);
    const s = await until(turtle.sync, (x) => titles(x)[0] === 'C');
    expect(titles(s)).toEqual(['C', 'A', 'B']);
  });

  it('turns an idea into a plan and back, keeping its note', async () => {
    const { fish, turtle } = await pair();
    await fish.sync.addBucketItem({ title: 'Aquarium', note: 'Feed the otters', dueAt: null });
    const id = fish.sync.state.bucket[0]!.id;
    const dueAt = new Date(Date.now() + 5 * 86_400_000).toISOString();
    await fish.sync.updateBucketItem(id, { dueAt });

    const s = await until(turtle.sync, (x) => x.bucket[0]?.dueAt === dueAt);
    expect(titles(s)).toEqual([]);
    expect(comingUp(s.bucket, new Date()).map((b) => b.note)).toEqual(['Feed the otters']);

    await turtle.sync.updateBucketItem(id, { dueAt: null });
    expect(titles(turtle.sync.state)).toEqual(['Aquarium']);
  });

  it('keeps order sane after many moves into the same gap', async () => {
    const { fish } = await pair();
    for (const title of ['3', '2', '1'])
      await fish.sync.addBucketItem({ title, note: '', dueAt: null });
    // Keep dropping the last item between the first two.
    for (let i = 0; i < 70; i++) {
      const col = ideas(fish.sync.state.bucket);
      await fish.sync.moveBucketItem(col[2]!.id, 1);
    }
    const sorts = ideas(fish.sync.state.bucket).map((b) => b.sort);
    expect(new Set(sorts).size).toBe(3);
    expect([...sorts].sort((x, y) => x - y)).toEqual(sorts);
  });

  it('checks off with who and when, links a memory, and unlinks when it is deleted', async () => {
    const { fish, turtle } = await pair();
    await fish.sync.addBucketItem({ title: 'Stargazing', note: '', dueAt: null });
    const id = fish.sync.state.bucket[0]!.id;
    const s = await until(turtle.sync, (x) => x.bucket.length === 1);
    expect(s.bucket[0]!.done).toBe(false);

    const done = await turtle.sync.setBucketDone(id, true);
    expect(done.ok && done.value.doneBy).toBe(turtle.sync.state.session!.userId);
    const entry = await turtle.sync.saveEntry({
      happenedOn: '2026-12-01',
      title: 'Stargazing',
      note: '',
      tags: ['milestone'],
    });
    if (!entry.ok) throw new Error('saveEntry failed');
    await turtle.sync.linkBucketMemory(id, entry.value.id);
    const f = await until(fish.sync, (x) => x.bucket[0]?.scrapbookEntryId === entry.value.id);
    expect(f.bucket[0]!.done).toBe(true);

    await fish.sync.deleteEntry(f.scrapbook.find((e) => e.id === entry.value.id)!);
    const g = await until(turtle.sync, (x) => x.bucket[0]?.scrapbookEntryId === null);
    expect(g.bucket[0]!.done).toBe(true);

    await turtle.sync.setBucketDone(id, false);
    expect(turtle.sync.state.bucket[0]!.doneAt).toBeNull();
  });

  it('deletes for both', async () => {
    const { fish, turtle } = await pair();
    await fish.sync.addBucketItem({ title: 'Gone soon', note: '', dueAt: null });
    await until(turtle.sync, (x) => x.bucket.length === 1);
    await turtle.sync.deleteBucketItem(fish.sync.state.bucket[0]!.id);
    await until(fish.sync, (x) => x.bucket.length === 0);
  });

  it('keeps an idea added offline and adds it once when back online', async () => {
    const { fish, server } = await pair();
    fish.setOffline(true);
    const res = await fish.sync.addBucketItem({
      title: 'Train idea',
      note: '',
      dueAt: null,
    });
    expect(res.ok && res.value.pending).toBe(true);
    expect(fish.sync.state.pendingBucket.map((p) => p.title)).toEqual(['Train idea']);

    fish.setOffline(false);
    await fish.outbox.flush();
    await fish.outbox.flush();
    await fish.sync.refreshAll();
    const s = await until(fish.sync, (x) => x.pendingBucket.length === 0);
    expect(s.bucket.map((b) => b.title)).toEqual(['Train idea']);
    expect(server.bucket.length).toBe(1);
  });

  it('forgets this phone’s push subscription on sign-out', async () => {
    const { fish, server } = await pair();
    const sub = { endpoint: 'https://push.example.test/1', p256dh: 'k', auth: 'a', userAgent: 'x' };
    expect((await fish.sync.savePushSubscription(sub)).ok).toBe(true);
    expect(server.pushSubs.length).toBe(1);
    await fish.sync.signOut();
    expect(server.pushSubs.length).toBe(0);
  });
});
