import Dexie, { type Table } from 'dexie';
import type {
  BucketItem,
  PendingBucketItem,
  HistoryDay,
  Ping,
  Profile,
  ScrapbookEntry,
  Snapshot,
  Space,
  SpaceEvent,
  Today,
} from '../datasource/types.ts';
import type { OutboxItem, OutboxStore } from '../outbox/outbox.ts';

export interface SyncSnapshot {
  readonly userId: string;
  readonly me: Profile | null;
  readonly partner: Profile | null;
  readonly space: Space | null;
  readonly lastSyncAt: string | null;
  /** Hearts from the last day (optional: caches from before hearts existed lack it). */
  readonly pings?: readonly Ping[];
  readonly events?: readonly SpaceEvent[];
  /** Newest partner heart already announced; later ones are new. Never replays old toasts. */
  readonly heartsSeenAt?: string | null;
  readonly today?: Today | null;
  readonly history?: readonly HistoryDay[];
  /** An answer written offline, waiting in the outbox. */
  readonly pendingAnswer?: { readonly day: string; readonly body: string } | null;
  /** The last day your partner's answer was announced (so it's announced once). */
  readonly answerSeenDay?: string | null;
  readonly snapshots?: readonly Snapshot[];
  /** The last day your partner's snapshot was announced. */
  readonly snapSeenDay?: string | null;
  readonly scrapbook?: readonly ScrapbookEntry[];
  readonly bucket?: readonly BucketItem[];
  readonly pendingBucket?: readonly PendingBucketItem[];
}

/** What SyncService needs from the cache. Lets tests use an in-memory version. */
export interface SyncCache {
  loadSnapshot(): Promise<SyncSnapshot | null>;
  saveSnapshot(snapshot: SyncSnapshot): Promise<void>;
  /** Wipe everything (sign-out, account deletion): the cache is per person, not per PC. */
  clear(): Promise<void>;
  /** Small per-person values (drafts). Wiped with everything else on sign-out. */
  getValue(key: string): Promise<unknown>;
  setValue(key: string, value: unknown): Promise<void>;
}

interface KvRow {
  key: string;
  value: unknown;
}

type Row = { id: string } & Record<string, unknown>;

/** IndexedDB mirror of the read models. The UI renders from here first, then updates. */
export class TidepoolDB extends Dexie {
  kv!: Table<KvRow, string>;
  profiles!: Table<Profile, string>;
  today!: Table<{ day: string } & Record<string, unknown>, string>;
  answers!: Table<Row, string>;
  snapshots!: Table<Row, string>;
  scrapbook!: Table<Row, string>;
  bucket!: Table<Row, string>;
  events!: Table<Row, string>;
  outbox!: Table<OutboxItem, string>;

  constructor(name = 'tidepool') {
    super(name);
    this.version(1).stores({
      kv: 'key',
      profiles: 'userId',
      today: 'day',
      answers: 'id, day',
      snapshots: 'id, day',
      scrapbook: 'id, happenedOn',
      bucket: 'id, category',
      events: 'id, startsAt',
      outbox: 'id, nextAttemptAt',
    });
  }
}

export class DexieSyncCache implements SyncCache {
  constructor(private readonly db: TidepoolDB) {}

  async loadSnapshot(): Promise<SyncSnapshot | null> {
    const row = await this.db.kv.get('sync');
    return (row?.value as SyncSnapshot | undefined) ?? null;
  }

  async saveSnapshot(snapshot: SyncSnapshot): Promise<void> {
    await this.db.transaction('rw', this.db.kv, this.db.profiles, async () => {
      await this.db.kv.put({ key: 'sync', value: snapshot });
      await this.db.profiles.clear();
      const profiles = [snapshot.me, snapshot.partner].filter((p): p is Profile => p !== null);
      await this.db.profiles.bulkPut(profiles);
    });
  }

  async clear(): Promise<void> {
    await Promise.all(this.db.tables.map((t) => t.clear()));
  }

  async getValue(key: string): Promise<unknown> {
    return (await this.db.kv.get(key))?.value;
  }

  async setValue(key: string, value: unknown): Promise<void> {
    await this.db.kv.put({ key, value });
  }
}

export class DexieOutboxStore implements OutboxStore {
  constructor(private readonly db: TidepoolDB) {}
  all() {
    return this.db.outbox.orderBy('nextAttemptAt').toArray();
  }
  async put(item: OutboxItem) {
    await this.db.outbox.put(item);
  }
  async delete(id: string) {
    await this.db.outbox.delete(id);
  }
}
