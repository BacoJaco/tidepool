import { DexieOutboxStore, DexieSyncCache, TidepoolDB } from './cache/db.ts';
import { drawDemoPhoto } from './datasource/demo-photo.ts';
import { FakeDataSource, FakeServer } from './datasource/fake.ts';
import { SupabaseDataSource } from './datasource/supabase.ts';
import type { DataSource } from './datasource/types.ts';
import { secureStorageAdapter } from './auth/secure-storage.ts';
import { Outbox } from './outbox/outbox.ts';
import type { SecureStore } from './platform/index.ts';
import { answerOutboxHandler, bucketOutboxHandler, SyncService } from './sync/sync-service.ts';
import { WeatherService } from './weather/forecast.ts';

export interface BackendConfig {
  supabaseUrl: string | undefined;
  supabaseAnonKey: string | undefined;
  appUrl?: string | undefined;
  /** Desktop: persist the session in the OS credential store. */
  secureStore?: SecureStore;
  detectSessionInUrl?: boolean;
  /** Use the in-memory fake backend (UI development without Supabase). */
  fake?: boolean;
}

/** Wire DataSource + cache + outbox + SyncService for an app. */
export function createBackend(cfg: BackendConfig): {
  ds: DataSource;
  sync: SyncService;
  weather: WeatherService;
  fake: boolean;
} {
  let ds: DataSource;
  if (cfg.fake || !cfg.supabaseUrl || !cfg.supabaseAnonKey) {
    const server = new FakeServer();
    server.addUser('fish@test.local', 'tidepool-local-dev');
    server.addUser('turtle@test.local', 'tidepool-local-dev');
    server.autoPartnerMs = 3000;
    server.demoHeartMs = 60_000;
    server.demoAnswerMs = 20_000;
    server.demoPokeBackMs = 9_000;
    server.demoSnapMs = 30_000;
    server.demoScrapbookMs = 8_000;
    if (typeof OffscreenCanvas !== 'undefined') server.demoPhoto = drawDemoPhoto;
    ds = new FakeDataSource(server);
  } else {
    ds = new SupabaseDataSource({
      url: cfg.supabaseUrl,
      anonKey: cfg.supabaseAnonKey,
      ...(cfg.appUrl ? { appUrl: cfg.appUrl } : {}),
      ...(cfg.secureStore ? { storage: secureStorageAdapter(cfg.secureStore) } : {}),
      ...(cfg.detectSessionInUrl !== undefined
        ? { detectSessionInUrl: cfg.detectSessionInUrl }
        : {}),
    });
  }
  const db = new TidepoolDB();
  // Writes that can wait for the network. Hearts deliberately aren't here (ADR-031).
  const outbox = new Outbox(
    new DexieOutboxStore(db),
    { answer: answerOutboxHandler(ds), bucket: bucketOutboxHandler(ds) },
    { onDrop: (item, error) => void sync.outboxDropped(item, error) },
  );
  const sync: SyncService = new SyncService(ds, new DexieSyncCache(db), { outbox });
  const weather = new WeatherService({
    store: {
      get: async (key) => (await db.kv.get(key))?.value,
      set: async (key, value) => void (await db.kv.put({ key, value })),
    },
  });
  return { ds, sync, weather, fake: ds instanceof FakeDataSource };
}
