import { afterEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { DexieSyncCache, TidepoolDB } from '../cache/db.ts';
import { FakeDataSource, FakeServer } from '../datasource/fake.ts';
import type { Profile, ProfileInput } from '../datasource/types.ts';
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

/** Pretends every file is a 4000×3000 photo; output is a plain JPEG header. */
const codec: PhotoCodec = {
  async decode(file) {
    if (file.size === 0) throw new Error('empty');
    return { width: 4000, height: 3000, source: null, close: () => undefined };
  },
  async encode() {
    return new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xda, 0, 2, 0xff, 0xd9])], {
      type: 'image/jpeg',
    });
  },
};

const services: SyncService[] = [];
let dbN = 0;

async function device(server: FakeServer) {
  const sync = new SyncService(
    new FakeDataSource(server),
    new DexieSyncCache(new TidepoolDB(`snap-${++dbN}`)),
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
  await until(fish, (s) => s.partner !== null && s.today !== null);
  await until(turtle, (s) => s.today !== null);
  return { fish, turtle };
}

const photo = () => new Blob([new Uint8Array(100)], { type: 'image/jpeg' });

afterEach(() => {
  for (const s of services.splice(0)) s.stop();
});

describe('daily snapshot', () => {
  it('hides the partner’s photo, and its link, until you send yours', async () => {
    const { fish, turtle } = await pair();
    const heard: (Profile | null)[] = [];
    turtle.onPartnerSnapped((p) => heard.push(p));

    const sent = await fish.sendSnapshot(photo());
    if (!sent.ok) throw new Error(`send failed: ${sent.error.code}`);
    expect([sent.value.width, sent.value.height]).toEqual([2048, 1536]);
    expect(fish.state.today?.mySnapshot?.id).toBe(sent.value.id);

    const t = await until(turtle, (s) => s.today?.partnerSnapped === true);
    expect(t.today?.partnerSnapshot).toBeNull();
    expect(t.snapshots).toEqual([]);
    expect(await turtle.photoUrls([sent.value.thumbPath, sent.value.storagePath])).toEqual({});
    expect(heard.map((p) => p?.displayName)).toEqual(['Fish']);

    await turtle.sendSnapshot(photo());
    expect(turtle.state.today?.partnerSnapshot?.id).toBe(sent.value.id);
    const urls = await turtle.photoUrls([sent.value.thumbPath]);
    expect(urls[sent.value.thumbPath]).toMatch(/^blob:/);
    expect(turtle.state.snapshots).toHaveLength(2);
  });

  it('allows one photo a day and explains bad files', async () => {
    const { fish } = await pair();
    expect((await fish.sendSnapshot(photo())).ok).toBe(true);
    const again = await fish.sendSnapshot(photo());
    expect(again.ok ? null : again.error.reason).toBe('already_snapped');

    const { turtle } = await pair();
    const bad = await turtle.sendSnapshot(new Blob([]));
    expect(bad.ok ? null : bad.error.reason).toBe('photo_unsupported');
  });
});
