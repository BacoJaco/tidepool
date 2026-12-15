import { afterEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { DexieSyncCache, TidepoolDB } from '../cache/db.ts';
import { FakeDataSource, FakeServer } from '../datasource/fake.ts';
import { cleanTag, type ProfileInput } from '../datasource/types.ts';
import type { PhotoCodec } from '../images/photo.ts';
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

/** Empty files can't be decoded; anything else is a 4000×3000 photo. */
const codec: PhotoCodec = {
  async decode(file) {
    if (file.size === 0) throw new Error('empty');
    return { width: 4000, height: 3000, source: null, close: () => undefined };
  },
  async encode() {
    return new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0, 2, 0xff, 0xd9])]);
  },
};

const services: SyncService[] = [];
let dbN = 0;

async function device(server: FakeServer) {
  const sync = new SyncService(
    new FakeDataSource(server),
    new DexieSyncCache(new TidepoolDB(`book-${++dbN}`)),
    { debounceMs: 5, photoCodec: codec },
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

const photo = () => new Blob([new Uint8Array(10)], { type: 'image/jpeg' });

afterEach(() => {
  for (const s of services.splice(0)) s.stop();
});

describe('scrapbook', () => {
  it('creates a memory, uploads photos one by one, and shares it', async () => {
    const { fish, turtle } = await pair();
    const made = await fish.saveEntry({
      happenedOn: '2026-12-01',
      title: '  Minecraft castle ',
      note: 'We finished the tower!',
      tags: ['minecraft', 'milestone'],
    });
    if (!made.ok) throw new Error('saveEntry failed');
    expect(made.value.title).toBe('Minecraft castle');

    expect(fish.addPhotos(made.value.id, [photo(), new Blob([]), photo()])).toBe(3);
    await fish.uploadsSettled();
    const failed = fish.state.uploads;
    expect(failed.map((u) => u.status)).toEqual(['failed']);
    expect(failed[0]?.error).toMatch(/JPG or PNG/);
    fish.dismissUpload(failed[0]!.key);

    const seen = await until(turtle, (s) => s.scrapbook[0]?.photos.length === 2);
    const entry = seen.scrapbook[0]!;
    expect(entry.tags).toEqual(['minecraft', 'milestone']);
    expect(entry.photos.map((p) => p.sort)).toEqual([0, 1]);

    const urls = await turtle.photoUrls([entry.photos[0]!.thumbPath], 'scrapbook');
    expect(urls[entry.photos[0]!.thumbPath]).toMatch(/^blob:/);
  });

  it('stops at 20 photos and removes files when an entry or photo is deleted', async () => {
    const { server, fish } = await pair();
    const made = await fish.saveEntry({ happenedOn: '2026-12-02', title: '', note: '', tags: [] });
    if (!made.ok) throw new Error('saveEntry failed');
    expect(fish.addPhotos(made.value.id, Array.from({ length: 25 }, photo))).toBe(20);
    await fish.uploadsSettled();
    await fish.refreshAll();
    const entry = fish.state.scrapbook.find((e) => e.id === made.value.id)!;
    expect(entry.photos).toHaveLength(20);
    expect(server.scrapbookFiles.size).toBe(40);

    await fish.deletePhoto(entry.photos[0]!);
    expect(server.scrapbookFiles.size).toBe(38);
    await fish.deleteEntry(fish.state.scrapbook.find((e) => e.id === made.value.id)!);
    expect(server.scrapbookFiles.size).toBe(0);
    expect(fish.state.scrapbook).toEqual([]);
  });

  it('refuses bad tags and cleans typed ones', async () => {
    const { fish } = await pair();
    const bad = await fish.saveEntry({
      happenedOn: '2026-12-02',
      title: '',
      note: '',
      tags: ['No Spaces'],
    });
    expect(bad.ok).toBe(false);
    expect(cleanTag('  #Date Night! ')).toBe('date-night');
    expect(cleanTag('???')).toBeNull();
    expect(cleanTag('x'.repeat(40))).toHaveLength(24);
  });
});
