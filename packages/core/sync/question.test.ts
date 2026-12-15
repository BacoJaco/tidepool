import { afterEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { DexieOutboxStore, DexieSyncCache, TidepoolDB } from '../cache/db.ts';
import { FakeDataSource, FakeServer } from '../datasource/fake.ts';
import type { DataSource, ProfileInput } from '../datasource/types.ts';
import { err } from '../errors/index.ts';
import { Outbox } from '../outbox/outbox.ts';
import {
  answerOutboxHandler,
  SyncService,
  type PartnerAnswered,
  type SyncState,
} from './sync-service.ts';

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

/** A device; `offline()` makes every answer send fail as if the network were down. */
async function device(server: FakeServer) {
  const real = new FakeDataSource(server);
  let down = false;
  const ds = new Proxy(real, {
    get(target, prop, receiver) {
      if (prop === 'submitAnswer' && down) return async () => err('offline');
      const v = Reflect.get(target, prop, receiver);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  }) as DataSource;
  const db = new TidepoolDB(`question-${++dbN}`);
  const store = new DexieOutboxStore(db);
  const outbox: Outbox = new Outbox(
    store,
    { answer: answerOutboxHandler(ds) },
    { onDrop: (item, e) => void sync.outboxDropped(item, e), schedule: () => {} },
  );
  const sync: SyncService = new SyncService(ds, new DexieSyncCache(db), { debounceMs: 5, outbox });
  services.push(sync);
  await sync.start();
  return { sync, outbox, store, setOffline: (v: boolean) => (down = v) };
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
  await until(fish.sync, (s) => s.partner !== null && s.today !== null);
  await until(turtle.sync, (s) => s.today !== null);
  return { fish, turtle };
}

afterEach(() => {
  for (const s of services.splice(0)) s.stop();
});

describe('daily question', () => {
  it('shares one question and hides the partner’s answer until you answer', async () => {
    const { fish, turtle } = await pair();
    expect(fish.sync.state.today?.prompt?.text).toBe(turtle.sync.state.today?.prompt?.text);

    const said: PartnerAnswered[] = [];
    turtle.sync.onPartnerAnswered((a) => said.push(a));

    expect((await fish.sync.submitAnswer('  The sunset  ')).ok).toBe(true);
    expect(fish.sync.state.today?.myAnswer?.body).toBe('The sunset');
    expect(fish.sync.state.today?.partnerAnswer).toBeNull();

    const t = await until(turtle.sync, (s) => s.today?.partnerAnswered === true);
    expect(t.today?.partnerAnswer).toBeNull(); // blind until Turtle answers
    expect(said).toEqual([
      { from: expect.objectContaining({ displayName: 'Fish' }), yourTurn: true },
    ]);

    await turtle.sync.submitAnswer('Your laugh');
    expect(turtle.sync.state.today?.partnerAnswer?.body).toBe('The sunset');
    const f = await until(fish.sync, (s) => s.today?.partnerAnswer !== null);
    expect(f.today?.partnerAnswer?.body).toBe('Your laugh');

    expect(f.history[0]?.answers.map((a) => a.body).sort()).toEqual(['The sunset', 'Your laugh']);
  });

  it('says so when you answer twice and keeps the first answer', async () => {
    const { fish } = await pair();
    await fish.sync.submitAnswer('First');
    const again = await fish.sync.submitAnswer('Second');
    expect(!again.ok && again.error.reason).toBe('already_answered');
    expect(fish.sync.state.today?.myAnswer?.body).toBe('First');
  });

  it('never puts an offline answer on a newer question; the words come back as a draft', async () => {
    const { fish } = await pair();
    fish.setOffline(true);
    await fish.sync.submitAnswer('Written last night');
    // Pretend the question it answered was yesterday's.
    const [item] = await fish.store.all();
    await fish.store.put({
      ...item!,
      payload: { ...(item!.payload as object), day: '2000-01-01' },
    });

    fish.setOffline(false);
    await fish.outbox.flush();
    await until(fish.sync, (s) => s.pendingAnswer === null);
    await fish.sync.refreshAll();
    expect(fish.sync.state.today?.myAnswer).toBeNull();
    expect(await fish.store.all()).toEqual([]);
    expect(await fish.sync.getDraft(fish.sync.state.today!.day)).toBe('Written last night');
  });

  it('keeps an offline answer in the outbox and sends it when back online', async () => {
    const { fish } = await pair();
    fish.setOffline(true);
    const res = await fish.sync.submitAnswer('Written on the train');
    expect(res.ok && res.value.pending).toBe(true);
    expect(fish.sync.state.pendingAnswer?.body).toBe('Written on the train');

    fish.setOffline(false);
    await fish.outbox.flush();
    await fish.sync.refreshAll();
    const s = await until(fish.sync, (x) => x.today?.myAnswer !== null);
    expect(s.today?.myAnswer?.body).toBe('Written on the train');
    expect(s.pendingAnswer).toBeNull();
  });

  it('keeps drafts per day', async () => {
    const { fish } = await pair();
    const day = fish.sync.state.today!.day;
    await fish.sync.saveDraft(day, 'half a thought');
    expect(await fish.sync.getDraft(day)).toBe('half a thought');
    expect(await fish.sync.getDraft('2000-01-01')).toBe('');
  });

  it('lets either person move the shared day', async () => {
    const { fish, turtle } = await pair();
    expect((await turtle.sync.setHomeTimezone('Europe/London')).ok).toBe(true);
    await until(fish.sync, (s) => s.space?.homeTimezone === 'Europe/London');
    expect((await fish.sync.setHomeTimezone('Not/AZone')).ok).toBe(false);
  });
});
