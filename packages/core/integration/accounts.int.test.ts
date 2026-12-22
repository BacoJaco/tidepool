// End-to-end checks of SupabaseDataSource against a real (local) Supabase stack: pairing,
// leaving, and account deletion including photo files. Runs in CI after `supabase start`;
// skipped locally unless TIDEPOOL_IT_* variables are set.

import { createClient, type SupportedStorage } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { SupabaseDataSource } from '../datasource/supabase.ts';
import { hasExif } from '../images/photo.ts';
import { DEFAULT_NOTIFY } from '../profile/prefs.ts';
import { DEFAULT_THEME } from '../profile/theme.ts';

// Node global; core's tsconfig deliberately has no Node types.
declare const process: { env: Record<string, string | undefined> };

const url = process.env['TIDEPOOL_IT_URL'];
const anonKey = process.env['TIDEPOOL_IT_ANON_KEY'];
const serviceKey = process.env['TIDEPOOL_IT_SERVICE_KEY'];
const enabled = Boolean(url && anonKey && serviceKey);

function memoryStorage(): SupportedStorage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
}

const PROFILE = {
  avatarId: 'fish',
  timezone: 'America/Los_Angeles',
  cityLabel: null,
  lat: null,
  lon: null,
  sleepStart: null,
  sleepEnd: null,
  tempUnit: 'F' as const,
};

// A tiny but well-formed JPEG (1x1).
const JPEG = Uint8Array.from(
  atob(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==',
  ),
  (c) => c.charCodeAt(0),
);

describe.skipIf(!enabled)('accounts against local Supabase', () => {
  // Created lazily: the describe body runs during collection even when skipped.
  let adminClient: ReturnType<typeof createClient> | undefined;
  const admin = () =>
    (adminClient ??= createClient(url!, serviceKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    }));

  async function person(name: string) {
    const email = `${name}-${crypto.randomUUID().slice(0, 8)}@example.test`;
    const password = `pw-${crypto.randomUUID()}`;
    const created = await admin().auth.admin.createUser({ email, password, email_confirm: true });
    expect(created.error).toBeNull();
    const ds = new SupabaseDataSource({ url: url!, anonKey: anonKey!, storage: memoryStorage() });
    const session = await ds.signIn(email, password);
    if (!session.ok) throw new Error(`sign-in failed: ${session.error.code}`);
    const profile = await ds.saveProfile({ ...PROFILE, displayName: name });
    expect(profile.ok).toBe(true);
    return { ds, email, password, id: session.value.userId };
  }

  async function pair() {
    const fish = await person('Fish');
    const turtle = await person('Turtle');
    const created = await fish.ds.createSpace('America/Los_Angeles');
    if (!created.ok) throw new Error(`createSpace failed: ${created.error.code}`);
    const joined = await turtle.ds.joinSpace(created.value.inviteCode.toLowerCase());
    expect(joined).toEqual({ ok: true, value: created.value.spaceId });
    return { fish, turtle, spaceId: created.value.spaceId, code: created.value.inviteCode };
  }

  it('pairs two people, blocks a third, and leaves one-sidedly', async () => {
    const { fish, turtle, spaceId, code } = await pair();

    const fishSpace = await fish.ds.getSpace();
    expect(fishSpace.ok && [...(fishSpace.value?.memberIds ?? [])].sort()).toEqual(
      [fish.id, turtle.id].sort(),
    );
    const profiles = await turtle.ds.listProfiles();
    expect(profiles.ok && profiles.value.map((p) => p.displayName).sort()).toEqual([
      'Fish',
      'Turtle',
    ]);

    const crab = await person('Crab');
    const denied = await crab.ds.joinSpace(code);
    expect(!denied.ok && denied.error.reason).toBe('invalid_code');
    const crabSpace = await crab.ds.getSpace();
    expect(crabSpace).toEqual({ ok: true, value: null });
    const crabProfiles = await crab.ds.listProfiles();
    expect(crabProfiles.ok && crabProfiles.value.map((p) => p.displayName)).toEqual(['Crab']);

    const left = await turtle.ds.leaveSpace(false);
    expect(left.ok).toBe(true);
    expect(await turtle.ds.getSpace()).toEqual({ ok: true, value: null });
    const after = await fish.ds.getSpace();
    expect(after.ok && after.value).toMatchObject({
      id: spaceId,
      status: 'dissolved',
      memberIds: [fish.id],
    });

    const again = await turtle.ds.createSpace('UTC');
    expect(again.ok).toBe(true);
  });

  it('asks one question a day and reveals answers only after answering', async () => {
    const { fish, turtle, spaceId } = await pair();
    const t1 = await fish.ds.getToday();
    const t2 = await turtle.ds.getToday();
    if (!t1.ok || !t2.ok) throw new Error('getToday failed');
    expect(t1.value.prompt?.id).toBe(t2.value.prompt?.id);
    expect(Date.parse(t1.value.rolloverAt)).toBeGreaterThan(Date.now());

    const firstId = crypto.randomUUID();
    const mine = await fish.ds.submitAnswer(spaceId, 'Fish says hi', firstId);
    if (!mine.ok) throw new Error(`submitAnswer failed: ${mine.error.code}`);
    // A retry of the same answer hands back the stored one.
    const retry = await fish.ds.submitAnswer(spaceId, 'Fish says hi', firstId);
    expect(retry.ok && retry.value.id).toBe(mine.value.id);
    // A different second answer is refused and the first one stays.
    const again = await fish.ds.submitAnswer(spaceId, 'Second try', crypto.randomUUID());
    expect(!again.ok && again.error.reason).toBe('already_answered');
    // An answer queued for a day that has ended is refused, not filed under today.
    const stale = await fish.ds.submitAnswer(spaceId, 'Old', crypto.randomUUID(), '2000-01-01');
    expect(!stale.ok && stale.error.reason).toBe('stale_day');

    const blind = await turtle.ds.getToday();
    expect(blind.ok && blind.value.partnerAnswered).toBe(true);
    expect(blind.ok && blind.value.partnerAnswer).toBeNull();
    const hiddenHistory = await turtle.ds.listHistory();
    expect(hiddenHistory.ok && hiddenHistory.value[0]?.answers.length).toBe(0);

    await turtle.ds.submitAnswer(spaceId, 'Turtle says hi', crypto.randomUUID());
    const revealed = await turtle.ds.getToday();
    expect(revealed.ok && revealed.value.partnerAnswer?.body).toBe('Fish says hi');
    const history = await fish.ds.listHistory();
    expect(history.ok && history.value[0]?.answers.map((a) => a.body).sort()).toEqual([
      'Fish says hi',
      'Turtle says hi',
    ]);

    expect((await turtle.ds.setHomeTimezone('Europe/London')).ok).toBe(true);
    const space = await fish.ds.getSpace();
    expect(space.ok && space.value?.homeTimezone).toBe('Europe/London');
  });

  it('hides a snapshot from the partner until they send theirs, without metadata', async () => {
    const { fish, turtle, spaceId } = await pair();
    const today = await fish.ds.getToday();
    if (!today.ok) throw new Error('getToday failed');
    const day = today.value.day;
    const photo = {
      full: new Blob([JPEG], { type: 'image/jpeg' }),
      thumb: new Blob([JPEG], { type: 'image/jpeg' }),
      width: 1,
      height: 1,
    };
    const mine = await fish.ds.uploadSnapshot(spaceId, day, photo, crypto.randomUUID());
    if (!mine.ok) throw new Error(`uploadSnapshot failed: ${mine.error.code}`);

    // Before Turtle sends one: no row, no link.
    const blind = await turtle.ds.getToday();
    expect(blind.ok && blind.value.partnerSnapped).toBe(true);
    expect(blind.ok && blind.value.partnerSnapshot).toBeNull();
    const denied = await turtle.ds.signPhotoUrls('snapshots', [
      mine.value.storagePath,
      mine.value.thumbPath,
    ]);
    expect(denied.ok && denied.value).toEqual({});
    // Not even a direct download.
    const direct = await turtle.ds.client.storage
      .from('snapshots')
      .download(mine.value.storagePath);
    expect(direct.data).toBeNull();

    // Uploading under someone else's name or another day is refused by storage.
    const forged = await turtle.ds.client.storage
      .from('snapshots')
      .upload(`${spaceId}/${day}/${fish.id}.jpg`, photo.full, { contentType: 'image/jpeg' });
    expect(forged.error).not.toBeNull();

    const theirs = await turtle.ds.uploadSnapshot(spaceId, day, photo, crypto.randomUUID());
    expect(theirs.ok).toBe(true);
    const urls = await turtle.ds.signPhotoUrls('snapshots', [mine.value.storagePath]);
    const url = urls.ok ? urls.value[mine.value.storagePath] : undefined;
    expect(url).toBeTruthy();
    const bytes = new Uint8Array(await (await fetch(url!)).arrayBuffer());
    expect(bytes.length).toBeGreaterThan(0);
    expect(hasExif(bytes)).toBe(false);

    const list = await fish.ds.listSnapshots();
    expect(list.ok && list.value.length).toBe(2);
  });

  it('shares scrapbook memories and removes their files on delete', async () => {
    const { fish, turtle, spaceId } = await pair();
    const made = await fish.ds.saveEntry(
      spaceId,
      { happenedOn: '2026-12-01', title: 'Castle', note: 'Done!', tags: ['minecraft'] },
      { clientId: crypto.randomUUID() },
    );
    if (!made.ok) throw new Error(`saveEntry failed: ${made.error.code}`);
    const photo = {
      full: new Blob([JPEG], { type: 'image/jpeg' }),
      thumb: new Blob([JPEG], { type: 'image/jpeg' }),
      width: 1,
      height: 1,
    };
    const added = await fish.ds.addEntryPhoto(
      spaceId,
      made.value.id,
      crypto.randomUUID(),
      photo,
      0,
    );
    if (!added.ok) throw new Error(`addEntryPhoto failed: ${added.error.code}`);

    const seen = await turtle.ds.listScrapbook();
    expect(seen.ok && seen.value[0]?.photos.map((p) => p.id)).toEqual([added.value.id]);
    const urls = await turtle.ds.signPhotoUrls('scrapbook', [added.value.thumbPath]);
    expect(urls.ok && urls.value[added.value.thumbPath]).toBeTruthy();

    const edited = await turtle.ds.saveEntry(
      spaceId,
      { happenedOn: '2026-12-01', title: 'Castle!', note: '', tags: ['minecraft', 'milestone'] },
      { id: made.value.id },
    );
    expect(edited.ok && edited.value.tags).toEqual(['minecraft', 'milestone']);
    const badTags = await fish.ds.saveEntry(
      spaceId,
      { happenedOn: '2026-12-01', title: '', note: '', tags: ['Not OK'] },
      {},
    );
    expect(badTags.ok).toBe(false);

    if (!seen.ok || !seen.value[0]) throw new Error('no entry');
    expect((await turtle.ds.deleteEntry(seen.value[0])).ok).toBe(true);
    const left = await admin().storage.from('scrapbook').list(`${spaceId}/${made.value.id}`);
    expect(left.data ?? []).toEqual([]);
  });

  it('shares the bucket list, stamps who checked an item off and links a memory', async () => {
    const { fish, turtle, spaceId } = await pair();
    const clientId = crypto.randomUUID();
    const idea = { title: 'Ice skating', note: 'Bring gloves', dueAt: null, sort: 0 };
    const added = await fish.ds.addBucketItem(spaceId, idea, clientId);
    if (!added.ok) throw new Error(`addBucketItem failed: ${added.error.code}`);
    // A retry with the same client id lands once.
    const again = await fish.ds.addBucketItem(spaceId, idea, clientId);
    expect(again.ok && again.value.id).toBe(added.value.id);

    const moved = await turtle.ds.updateBucketItem(added.value.id, {
      dueAt: '2027-01-05T19:00:00.000Z',
      sort: -0.5,
    });
    if (!moved.ok) throw new Error(`updateBucketItem failed: ${moved.error.code}`);
    expect(Date.parse(moved.value.dueAt ?? '')).toBe(Date.parse('2027-01-05T19:00:00Z'));
    expect([moved.value.note, moved.value.sort]).toEqual(['Bring gloves', -0.5]);
    const done = await turtle.ds.updateBucketItem(added.value.id, { done: true });
    expect(done.ok && done.value.doneBy).toBe(turtle.id);
    expect(done.ok && done.value.doneAt).toBeTruthy();

    const entry = await turtle.ds.saveEntry(
      spaceId,
      { happenedOn: '2026-12-01', title: 'Ice skating', note: '', tags: ['visit'] },
      {},
    );
    if (!entry.ok) throw new Error('saveEntry failed');
    const linked = await fish.ds.updateBucketItem(added.value.id, {
      scrapbookEntryId: entry.value.id,
    });
    expect(linked.ok && linked.value.scrapbookEntryId).toBe(entry.value.id);
    const bad = await fish.ds.addBucketItem(spaceId, { ...idea, title: '' }, crypto.randomUUID());
    expect(bad.ok).toBe(false);

    // Another couple can't link to it or see it.
    const other = await pair();
    const theirs = await other.fish.ds.listBucket();
    expect(theirs.ok && theirs.value).toEqual([]);
    const otherEntry = await other.fish.ds.saveEntry(
      other.spaceId,
      { happenedOn: '2026-12-01', title: 'Theirs', note: '', tags: [] },
      {},
    );
    if (!otherEntry.ok) throw new Error('saveEntry failed');
    const cross = await fish.ds.updateBucketItem(added.value.id, {
      scrapbookEntryId: otherEntry.value.id,
    });
    expect(cross.ok).toBe(false);

    expect((await fish.ds.deleteBucketItem(added.value.id)).ok).toBe(true);
    const left = await turtle.ds.listBucket();
    expect(left.ok && left.value).toEqual([]);
  });

  it('keeps push subscriptions private and hands a phone to whoever signs in there', async () => {
    const { fish, turtle } = await pair();
    const sub = {
      endpoint: `https://push.example.test/${crypto.randomUUID()}`,
      p256dh:
        'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      auth: btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))),
      userAgent: 'test',
    };
    expect((await fish.ds.savePushSubscription(sub)).ok).toBe(true);
    // Saving again (e.g. on every app start) just refreshes it.
    expect((await fish.ds.savePushSubscription(sub)).ok).toBe(true);
    const seen = await turtle.ds.client.from('push_subscriptions').select('id');
    expect(seen.data).toEqual([]);
    // Turtle can't remove Fish's phone.
    await turtle.ds.deletePushSubscription(sub.endpoint);
    const mine = await fish.ds.client.from('push_subscriptions').select('endpoint');
    expect(mine.data).toEqual([{ endpoint: sub.endpoint }]);
    // The same phone, now signed in as Turtle: the endpoint (known only to that phone's push
    // service) moves to Turtle, so Fish stops being notified there.
    expect((await turtle.ds.savePushSubscription(sub)).ok).toBe(true);
    const moved = await fish.ds.client.from('push_subscriptions').select('endpoint');
    expect(moved.data).toEqual([]);
    expect((await turtle.ds.deletePushSubscription(sub.endpoint)).ok).toBe(true);
    const gone = await turtle.ds.client.from('push_subscriptions').select('endpoint');
    expect(gone.data).toEqual([]);
  });

  it('answers only database calls that carry the notify secret', async () => {
    const res = await fetch(`${url}/functions/v1/notify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-tidepool-secret': 'wrong' },
      body: JSON.stringify({ kind: 'heart', space_id: crypto.randomUUID(), actor: null }),
    });
    expect(res.status).toBe(403);
  });

  it('keeps hits and kisses waiting until the other person has seen them', async () => {
    const { fish, turtle, spaceId } = await pair();
    const clientId = crypto.randomUUID();
    expect((await fish.ds.sendPoke(spaceId, 'hit', clientId)).ok).toBe(true);
    // A retry with the same client id lands once.
    expect((await fish.ds.sendPoke(spaceId, 'hit', clientId)).ok).toBe(true);
    expect((await fish.ds.sendPoke(spaceId, 'kiss', crypto.randomUUID())).ok).toBe(true);
    const future = new Date(Date.now() + 60_000).toISOString();
    const waiting = await turtle.ds.listPokes(future);
    if (!waiting.ok) throw new Error(`listPokes failed: ${waiting.error.code}`);
    expect(waiting.value.map((p) => p.kind)).toEqual(['hit', 'kiss']);
    expect(waiting.value.every((p) => p.createdBy === fish.id && !p.seen)).toBe(true);
    expect((await turtle.ds.markPokesSeen(waiting.value.map((p) => p.id))).ok).toBe(true);
    const after = await turtle.ds.listPokes(future);
    expect(after.ok && after.value).toEqual([]);
    // Seen ones still count towards today, for both.
    const past = new Date(Date.now() - 60_000).toISOString();
    const today = await fish.ds.listPokes(past);
    expect(today.ok && today.value.map((p) => p.seen)).toEqual([true, true]);
  });

  it('sends hearts and keeps notification choices', async () => {
    const { fish, turtle, spaceId } = await pair();
    const since = new Date(Date.now() - 60_000).toISOString();

    const clientId = crypto.randomUUID();
    const sent = await fish.ds.sendPing(spaceId, clientId);
    if (!sent.ok) throw new Error(`sendPing failed: ${sent.error.code}`);
    expect(sent.value.createdBy).toBe(fish.id);
    // A retry with the same client id lands once.
    const retried = await fish.ds.sendPing(spaceId, clientId);
    expect(retried.ok && retried.value.id).toBe(sent.value.id);
    const seen = await turtle.ds.listPings(since);
    expect(seen.ok && seen.value.map((p) => p.id)).toEqual([sent.value.id]);

    const saved = await fish.ds.saveProfile({
      ...PROFILE,
      displayName: 'Fish',
      notifyPrefs: { ...DEFAULT_NOTIFY, heartSound: false, nudgeAt: '19:30' },
      quietHours: { start: '22:00', end: '07:30' },
    });
    expect(saved.ok && saved.value.notifyPrefs?.heartSound).toBe(false);
    expect(saved.ok && saved.value.notifyPrefs?.nudgeAt).toBe('19:30');
    expect(saved.ok && saved.value.quietHours).toEqual({ start: '22:00', end: '07:30' });

    const themed = await fish.ds.saveProfile({
      ...PROFILE,
      displayName: 'Fish',
      theme: {
        ...DEFAULT_THEME,
        fishBall: true,
        ui: 'dark',
        bubbles: false,
        accessory: 'bow',
        avatar: { kind: 'fish', colours: { body: '#4fb0c8' }, paint: { '12,6': '#ffffff' } },
        saved: [
          null,
          { kind: 'fish', colours: {}, paint: {}, accessory: 'flower' },
          null,
          null,
          null,
        ],
      },
    });
    expect(themed.ok && themed.value.theme).toEqual({
      fishBall: true,
      ui: 'dark',
      bubbles: false,
      accessory: 'bow',
      avatar: { kind: 'fish', colours: { body: '#4fb0c8' }, paint: { '12,6': '#ffffff' } },
      saved: [
        null,
        { kind: 'fish', colours: {}, paint: {}, accessory: 'flower' },
        null,
        null,
        null,
      ],
    });
  });

  it('deletes an account, its rows and its photo files', async () => {
    const { fish, turtle, spaceId } = await pair();

    const entry = await fish.ds.client
      .from('scrapbook_entries')
      .insert({ happened_on: '2026-12-01', title: 'Movie night' } as never)
      .select('id')
      .single();
    expect(entry.error).toBeNull();
    const entryId = (entry.data as { id: string }).id;
    const photoId = crypto.randomUUID();
    const base = `${spaceId}/${entryId}/${photoId}`;
    for (const path of [`${base}.jpg`, `${base}_thumb.jpg`]) {
      const up = await fish.ds.client.storage
        .from('scrapbook')
        .upload(path, new Blob([JPEG], { type: 'image/jpeg' }), { contentType: 'image/jpeg' });
      expect(up.error).toBeNull();
    }
    const photo = await fish.ds.client.from('scrapbook_photos').insert({
      id: photoId,
      entry_id: entryId,
      storage_path: `${base}.jpg`,
      thumb_path: `${base}_thumb.jpg`,
      width: 1,
      height: 1,
    } as never);
    expect(photo.error).toBeNull();

    const listBefore = await admin().storage.from('scrapbook').list(`${spaceId}/${entryId}`);
    expect(listBefore.data?.length).toBe(2);

    const deleted = await fish.ds.deleteAccount();
    expect(deleted).toEqual({ ok: true, value: undefined });

    const listAfter = await admin().storage.from('scrapbook').list(`${spaceId}/${entryId}`);
    expect(listAfter.data ?? []).toEqual([]);

    const user = await admin().auth.admin.getUserById(fish.id);
    expect(user.data.user).toBeNull();

    const signIn = await fish.ds.signIn(fish.email, fish.password);
    expect(!signIn.ok && signIn.error.reason).toBe('invalid_credentials');

    const turtleSpace = await turtle.ds.getSpace();
    expect(turtleSpace.ok && turtleSpace.value?.status).toBe('dissolved');
    const entries = await turtle.ds.client.from('scrapbook_entries').select('id');
    expect(entries.data).toEqual([]);
  });
});
