import { afterEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { DexieOutboxStore, DexieSyncCache, TidepoolDB } from '../cache/db.ts';
import { FakeDataSource, FakeServer } from '../datasource/fake.ts';
import type { DataSource, ProfileInput } from '../datasource/types.ts';
import { err } from '../errors/index.ts';
import { Outbox } from '../outbox/outbox.ts';
import { inCategory } from '../bucket/bucket.ts';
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

const titles = (s: SyncState, c: Parameters<typeof inCategory>[1]) =>
  inCategory(s.bucket, c).map((b) => b.title);

afterEach(() => {
  for (const s of services.splice(0)) s.stop();
});

describe('bucket list', () => {
  it('adds ideas on top and shares them', async () => {
    const { fish, turtle } = await pair();
    await fish.sync.addBucketItem({ title: 'Ice skating', note: '', category: 'next-visit' });
    await fish.sync.addBucketItem({ title: '  Picnic ', note: '', category: 'next-visit' });
    expect(titles(fish.sync.state, 'next-visit')).toEqual(['Picnic', 'Ice skating']);
    const s = await until(turtle.sync, (x) => x.bucket.length === 2);
    expect(titles(s, 'next-visit')).toEqual(['Picnic', 'Ice skating']);
  });

  it('refuses empty or long titles', async () => {
    const { fish } = await pair();
    const empty = await fish.sync.addBucketItem({ title: ' ', note: '', category: 'someday' });
    const long = await fish.sync.addBucketItem({
      title: 'x'.repeat(121),
      note: '',
      category: 'someday',
    });
    expect(empty.ok || long.ok).toBe(false);
  });

  it('reorders and moves between categories, and the partner sees it', async () => {
    const { fish, turtle } = await pair();
    for (const title of ['C', 'B', 'A'])
      await fish.sync.addBucketItem({ title, note: '', category: 'someday' });
    const [a, , c] = inCategory(fish.sync.state.bucket, 'someday');
    // C to the top.
    await fish.sync.moveBucketItem(c!.id, 'someday', 0);
    expect(titles(fish.sync.state, 'someday')).toEqual(['C', 'A', 'B']);
    // A over to Minecraft.
    await fish.sync.moveBucketItem(a!.id, 'minecraft', 0);
    const s = await until(turtle.sync, (x) => titles(x, 'minecraft').length === 1);
    expect(titles(s, 'someday')).toEqual(['C', 'B']);
    expect(titles(s, 'minecraft')).toEqual(['A']);
  });

  it('keeps order sane after many moves into the same gap', async () => {
    const { fish } = await pair();
    for (const title of ['3', '2', '1'])
      await fish.sync.addBucketItem({ title, note: '', category: 'someday' });
    // Keep dropping the last item between the first two.
    for (let i = 0; i < 70; i++) {
      const col = inCategory(fish.sync.state.bucket, 'someday');
      await fish.sync.moveBucketItem(col[2]!.id, 'someday', 1);
    }
    const sorts = inCategory(fish.sync.state.bucket, 'someday').map((b) => b.sort);
    expect(new Set(sorts).size).toBe(3);
    expect([...sorts].sort((x, y) => x - y)).toEqual(sorts);
  });

  it('checks off with who and when, links a memory, and unlinks when it is deleted', async () => {
    const { fish, turtle } = await pair();
    await fish.sync.addBucketItem({ title: 'Stargazing', note: '', category: 'someday' });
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
    await fish.sync.addBucketItem({ title: 'Gone soon', note: '', category: 'someday' });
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
      category: 'someday',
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
