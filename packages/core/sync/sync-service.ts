import type { SyncCache, SyncSnapshot } from '../cache/db.ts';
import type {
  BucketInput,
  BucketItem,
  BucketPatch,
  PendingBucketItem,
  PushSubscriptionInput,
  DataSource,
  Answer,
  HistoryDay,
  Invite,
  Ping,
  Poke,
  PokeKind,
  Profile,
  ProfileInput,
  RealtimeStatus,
  EntryInput,
  PhotoBucket,
  ScrapbookEntry,
  ScrapbookPhoto,
  Session,
  Snapshot,
  Space,
  Today,
} from '../datasource/types.ts';
import { buildExport, type ExportProgress } from '../export/export.ts';
import { PhotoCache } from '../images/cache.ts';
import { PhotoError, preparePhoto, type PhotoCodec } from '../images/photo.ts';
import { MAX_BUCKET_TITLE, MAX_ENTRY_PHOTOS } from '../datasource/types.ts';
import { ideas, needsRenumber, sortAt } from '../bucket/bucket.ts';
import {
  appError,
  err,
  ok,
  type AppError,
  type AppErrorReason,
  type Result,
} from '../errors/index.ts';

const appErrorMessage = (reason: AppErrorReason) => appError('validation', reason).message;
import { DEFAULT_THEME, type ProfileTheme } from '../profile/theme.ts';
import {
  DEFAULT_NOTIFY,
  DEFAULT_QUIET,
  type NotifyPrefs,
  type QuietHours,
} from '../profile/prefs.ts';
import type { Outbox, OutboxHandler, OutboxItem } from '../outbox/outbox.ts';

export type SyncStatus =
  /** Starting up; nothing known yet. */
  | 'loading'
  | 'signedOut'
  /** Data is available (fresh or from cache). */
  | 'ready'
  /** Signed in, but the server can't be reached and nothing is cached yet. */
  | 'unavailable';

export interface SyncState {
  readonly status: SyncStatus;
  readonly session: Session | null;
  readonly me: Profile | null;
  readonly partner: Profile | null;
  readonly space: Space | null;
  readonly realtime: RealtimeStatus;
  readonly offline: boolean;
  readonly lastSyncAt: string | null;
  readonly error: AppError | null;
  /** Hearts from the last 24 hours, oldest first. */
  readonly pings: readonly Ping[];
  /** Hits and kisses from your partner that haven't played here yet, oldest first. */
  readonly pokes: readonly Poke[];
  /** Hits and kisses from both of you in the last 24 hours, for today's counts. */
  readonly recentPokes: readonly Poke[];
  /** Today's question, or null when not in a space (or not loaded yet). */
  readonly today: Today | null;
  /** Every day with a question, newest first, with the answers you may see. */
  readonly history: readonly HistoryDay[];
  /** An answer written offline: "Will send when online". */
  readonly pendingAnswer: { readonly day: string; readonly body: string } | null;
  /** Every snapshot you may see (yours, and your partner's from days you both snapped). */
  readonly snapshots: readonly Snapshot[];
  /** Scrapbook entries with their photos, newest day first. */
  readonly scrapbook: readonly ScrapbookEntry[];
  /** Photos being added to entries (finished ones drop off the list). */
  readonly uploads: readonly PhotoUploadItem[];
  /** Everything on your shared list: ideas, and plans (items with a date). */
  readonly bucket: readonly BucketItem[];
  /** Items added offline, waiting in the outbox: "Will add when online". */
  readonly pendingBucket: readonly PendingBucketItem[];
}

/** Outbox payload for a bucket-list item added offline. */
interface BucketPayload {
  readonly spaceId: string;
  readonly title: string;
  readonly note: string;
  /** Missing in items queued by older versions. */
  readonly dueAt?: string | null;
  readonly sort: number;
}

/** The outbox handler that adds bucket-list items written offline. Register it under 'bucket'. */
export function bucketOutboxHandler(ds: DataSource): OutboxHandler {
  return (item) => {
    const p = item.payload as BucketPayload;
    return ds.addBucketItem(p.spaceId, { ...p, dueAt: p.dueAt ?? null }, item.id);
  };
}

export interface PhotoUploadItem {
  readonly key: string;
  readonly entryId: string;
  readonly name: string;
  readonly status: 'waiting' | 'preparing' | 'uploading' | 'failed';
  readonly error: string | null;
}

/** Your partner answered today's question (announced once per day). */
export interface PartnerAnswered {
  readonly from: Profile | null;
  /** True when you haven't answered yet. */
  readonly yourTurn: boolean;
}

/** Outbox payload for an answer written offline. The outbox item id is its client id. */
interface AnswerPayload {
  readonly spaceId: string;
  readonly body: string;
  /** The day of the question it answers (missing in items queued by older versions). */
  readonly day?: string;
}

/** The outbox handler that sends answers written offline. Register it under 'answer'. */
export function answerOutboxHandler(ds: DataSource): OutboxHandler {
  return (item) => {
    const p = item.payload as AnswerPayload;
    return ds.submitAnswer(p.spaceId, p.body, item.id, p.day);
  };
}

/** Hearts from your partner that arrived since the last refresh. */
export interface IncomingHearts {
  readonly count: number;
  readonly from: Profile | null;
}

export interface SyncOptions {
  debounceMs?: number;
  /** Full refresh interval, a safety net for missed realtime events. */
  safetyIntervalMs?: number;
  outbox?: Outbox;
  now?: () => Date;
  /** Photo decoding/encoding; tests pass a fake. */
  photoCodec?: PhotoCodec;
  /** Where photo bytes are kept; tests pass one without Cache Storage. */
  photoCache?: PhotoCache;
}

const INITIAL: SyncState = {
  status: 'loading',
  session: null,
  me: null,
  partner: null,
  space: null,
  realtime: 'disconnected',
  offline: false,
  lastSyncAt: null,
  error: null,
  pings: [],
  pokes: [],
  recentPokes: [],
  today: null,
  history: [],
  pendingAnswer: null,
  snapshots: [],
  scrapbook: [],
  uploads: [],
  bucket: [],
  pendingBucket: [],
};

/** Signed links last an hour; reuse them for 50 minutes. */
const URL_TTL_MS = 50 * 60_000;

const DAY_MS = 86_400_000;

/**
 * The one owner of backend state on a device. Holds the session, mirrors read models into the
 * cache, listens to realtime change signals and refetches through normal RLS-protected reads.
 * Implements the Svelte store contract (`subscribe`), so components can use `$sync`.
 */
export class SyncService {
  #state: SyncState = INITIAL;
  readonly #listeners = new Set<(s: SyncState) => void>();
  readonly #heartListeners = new Set<(h: IncomingHearts) => void>();
  #heartsSeenAt: string | null = null;
  /** Played here, though the server may not have been told yet. Never played twice. */
  readonly #pokesSeen = new Set<string>();
  readonly #answerListeners = new Set<(a: PartnerAnswered) => void>();
  #answerSeenDay: string | null = null;
  readonly #snapListeners = new Set<(from: Profile | null) => void>();
  #snapSeenDay: string | null = null;
  readonly #urls = new Map<string, { url: string; at: number }>();
  readonly #photoCodec: PhotoCodec | undefined;
  readonly #photoCache: PhotoCache;
  /** Files waiting to upload, by upload key (kept for retries). */
  readonly #uploadFiles = new Map<string, File | Blob>();
  #uploading: Promise<void> | null = null;
  #pushEndpoint: string | null = null;
  #signOutHooks = new Set<() => Promise<void>>();
  #rolloverTimer: ReturnType<typeof setTimeout> | null = null;
  readonly #debounceMs: number;
  readonly #safetyIntervalMs: number;
  readonly #outbox: Outbox | undefined;
  readonly #now: () => Date;

  #unsubAuth: (() => void) | null = null;
  #unsubRealtime: (() => void) | null = null;
  #realtimeSpaceId: string | null = null;
  #debounceTimer: ReturnType<typeof setTimeout> | null = null;
  #safetyTimer: ReturnType<typeof setInterval> | null = null;
  #running: Promise<void> | null = null;
  #queued: Promise<void> | null = null;

  constructor(
    private readonly ds: DataSource,
    private readonly cache: SyncCache,
    opts: SyncOptions = {},
  ) {
    this.#debounceMs = opts.debounceMs ?? 250;
    this.#safetyIntervalMs = opts.safetyIntervalMs ?? 10 * 60_000;
    this.#outbox = opts.outbox;
    this.#now = opts.now ?? (() => new Date());
    this.#photoCodec = opts.photoCodec;
    this.#photoCache = opts.photoCache ?? new PhotoCache();
  }

  get state(): SyncState {
    return this.#state;
  }

  subscribe(run: (s: SyncState) => void): () => void {
    this.#listeners.add(run);
    run(this.#state);
    return () => this.#listeners.delete(run);
  }

  /** Called when hearts from your partner arrive (never for ones already announced). */
  onHearts(run: (h: IncomingHearts) => void): () => void {
    this.#heartListeners.add(run);
    return () => this.#heartListeners.delete(run);
  }

  /** Called when your partner answers today's question (once per day, never replayed). */
  onPartnerAnswered(run: (a: PartnerAnswered) => void): () => void {
    this.#answerListeners.add(run);
    return () => this.#answerListeners.delete(run);
  }

  /** Called when your partner sends today's snapshot (once per day, never replayed). */
  onPartnerSnapped(run: (from: Profile | null) => void): () => void {
    this.#snapListeners.add(run);
    return () => this.#snapListeners.delete(run);
  }

  async start(): Promise<void> {
    this.#unsubAuth = this.ds.onAuthChange((s) => void this.#onSession(s));
    this.#safetyTimer = setInterval(() => void this.refreshAll(), this.#safetyIntervalMs);
    await this.#onSession(await this.ds.getSession());
  }

  stop(): void {
    this.#unsubAuth?.();
    this.#unsubAuth = null;
    this.#setRealtime(null);
    if (this.#safetyTimer) clearInterval(this.#safetyTimer);
    if (this.#debounceTimer) clearTimeout(this.#debounceTimer);
    if (this.#rolloverTimer) clearTimeout(this.#rolloverTimer);
    this.#safetyTimer = this.#debounceTimer = this.#rolloverTimer = null;
  }

  /** Call on window focus, network back online, or resume from sleep. */
  resume(): Promise<void> {
    return this.refreshAll();
  }

  /**
   * Refetch everything. At most one run is in flight; calls made meanwhile share a single
   * follow-up run, so a change that lands mid-refresh is never missed.
   */
  refreshAll(): Promise<void> {
    if (!this.#running) {
      this.#running = this.#refreshOnce().finally(() => {
        this.#running = null;
      });
      return this.#running;
    }
    // `#running` settles only after its finally() cleared it, so this starts a fresh run.
    this.#queued ??= this.#running.then(() => {
      this.#queued = null;
      return this.refreshAll();
    });
    return this.#queued;
  }

  // ---------------------------------------------------------------------------
  // Actions. Each returns a Result and refreshes state on success.
  // ---------------------------------------------------------------------------

  signIn(email: string, password: string) {
    return this.ds.signIn(email, password);
  }

  signUp(email: string, password: string) {
    return this.ds.signUp(email, password);
  }

  requestPasswordReset(email: string) {
    return this.ds.requestPasswordReset(email);
  }

  /**
   * If the page was opened from a password-reset email, sign in with its token (works on any
   * device). Call before `start()`. Returns false when the URL holds no reset token.
   */
  async openRecoveryLink(search: string): Promise<Result<boolean>> {
    const params = new URLSearchParams(search);
    const tokenHash = params.get('token_hash');
    if (!tokenHash || params.get('type') !== 'recovery') return ok(false);
    const res = await this.ds.verifyRecoveryLink(tokenHash);
    return res.ok ? ok(true) : res;
  }

  updatePassword(password: string) {
    return this.ds.updatePassword(password);
  }

  /**
   * Remember this phone's push subscription for the signed-in person. Signing out removes it,
   * so the next person on this phone doesn't get the previous person's notifications.
   */
  async savePushSubscription(sub: PushSubscriptionInput): Promise<Result<void>> {
    const res = await this.ds.savePushSubscription(sub);
    if (res.ok) this.#pushEndpoint = sub.endpoint;
    return res;
  }

  async deletePushSubscription(endpoint: string): Promise<Result<void>> {
    const res = await this.ds.deletePushSubscription(endpoint);
    if (res.ok && this.#pushEndpoint === endpoint) this.#pushEndpoint = null;
    return res;
  }

  /**
   * Run something while still signed in, just before signing out (e.g. the phone app forgets
   * this device's push subscription). Returns an unsubscribe function.
   */
  onBeforeSignOut(hook: () => Promise<void>): () => void {
    this.#signOutHooks.add(hook);
    return () => this.#signOutHooks.delete(hook);
  }

  async signOut(scope: 'local' | 'global' = 'local'): Promise<Result<void>> {
    for (const hook of this.#signOutHooks) await hook().catch(() => undefined);
    if (this.#pushEndpoint) await this.ds.deletePushSubscription(this.#pushEndpoint);
    this.#pushEndpoint = null;
    const res = await this.ds.signOut(scope);
    // Local data goes even if the server call failed (e.g. offline).
    await this.#toSignedOut();
    return res.ok ? res : ok(undefined);
  }

  listAvatars() {
    return this.ds.listAvatars();
  }

  saveProfile(input: ProfileInput): Promise<Result<Profile>> {
    return this.#thenRefresh(this.ds.saveProfile(input));
  }

  /** Change cosmetic choices without touching the rest of the profile. */
  saveTheme(patch: Partial<ProfileTheme>): Promise<Result<Profile>> {
    const me = this.#state.me;
    if (!me) return Promise.resolve(err('auth'));
    const { userId, ...rest } = me;
    void userId;
    return this.saveProfile({ ...rest, theme: { ...DEFAULT_THEME, ...me.theme, ...patch } });
  }

  /** Send a "thinking of you" heart. Not queued offline: a heart should arrive now or not at all. */
  async sendHeart(): Promise<Result<Ping>> {
    const space = this.#state.space;
    if (!space || space.status !== 'active') return err('forbidden', 'no_space');
    const res = await this.ds.sendPing(space.id, crypto.randomUUID());
    if (res.ok) {
      // Show your own heart in the tally right away; the refresh confirms it.
      if (!this.#state.pings.some((p) => p.id === res.value.id))
        this.#set({ ...this.#state, pings: [...this.#state.pings, res.value] });
      this.#scheduleRefresh();
    }
    return res;
  }

  /** Hit or kiss your partner. Not queued offline, but it waits for them if they're away. */
  async sendPoke(kind: PokeKind): Promise<Result<void>> {
    const space = this.#state.space;
    if (!space || space.status !== 'active') return err('forbidden', 'no_space');
    const id = crypto.randomUUID();
    const res = await this.ds.sendPoke(space.id, kind, id);
    const me = this.#state.session?.userId;
    if (res.ok && me) {
      // Count it right away; the refresh confirms it.
      const mine = { id, kind, createdBy: me, createdAt: this.#now().toISOString(), seen: false };
      this.#set({ ...this.#state, recentPokes: [...this.#state.recentPokes, mine] });
      this.#scheduleRefresh();
    }
    return res;
  }

  /** These have played: take them off the list, on every device. */
  async markPokesSeen(ids: readonly string[]): Promise<void> {
    for (const id of ids) this.#pokesSeen.add(id);
    this.#set({
      ...this.#state,
      pokes: this.#state.pokes.filter((p) => !this.#pokesSeen.has(p.id)),
    });
    // If this fails, the next refresh tries again.
    await this.ds.markPokesSeen(ids);
  }

  /** What to play from a fresh list; tells the server again about any it missed. */
  #unplayed(all: readonly Poke[], me: string): readonly Poke[] {
    const pokes = all.filter((p) => p.createdBy !== me && !p.seen);
    const missed = pokes.filter((p) => this.#pokesSeen.has(p.id)).map((p) => p.id);
    if (missed.length > 0) void this.ds.markPokesSeen(missed);
    return pokes.filter((p) => !this.#pokesSeen.has(p.id));
  }

  /**
   * Answer today's question. Offline, the answer waits in the outbox and `pending` is true;
   * it's sent as soon as the server is reachable again.
   */
  async submitAnswer(body: string): Promise<Result<{ pending: boolean; answer: Answer | null }>> {
    const space = this.#state.space;
    const today = this.#state.today;
    if (!space || space.status !== 'active') return err('forbidden', 'no_space');
    const text = body.trim();
    if (!text || text.length > 1000) return err('validation');
    const res = await this.ds.submitAnswer(space.id, text, crypto.randomUUID(), today?.day);
    if (res.ok) {
      await this.refreshAll();
      return ok({ pending: false, answer: res.value });
    }
    if (res.error.reason === 'stale_day') {
      // The question changed at midnight while it was being written: show the new one and keep
      // the words in its box.
      await this.refreshAll();
      const now = this.#state.today;
      if (now && !now.myAnswer && !(await this.getDraft(now.day)).trim())
        await this.saveDraft(now.day, text);
      return res;
    }
    if ((res.error.code !== 'offline' && res.error.code !== 'paused') || !this.#outbox) return res;
    await this.#outbox.enqueue('answer', {
      spaceId: space.id,
      body: text,
      ...(today ? { day: today.day } : {}),
    } satisfies AnswerPayload);
    const pendingAnswer = { day: today?.day ?? '', body: text };
    this.#set({ ...this.#state, pendingAnswer });
    await this.#saveSnapshot();
    return ok({ pending: true, answer: null });
  }

  /**
   * Send today's snapshot: resize, strip metadata, upload. Not queued offline (a photo is large
   * and belongs to the moment); the caller shows the error and can try again.
   */
  async sendSnapshot(file: Blob): Promise<Result<Snapshot>> {
    const space = this.#state.space;
    const today = this.#state.today;
    if (!space || space.status !== 'active' || !today) return err('forbidden', 'no_space');
    if (today.mySnapshot) return err('conflict', 'already_snapped');
    // Just past midnight the cached day is stale, and the upload path must name the new day.
    let day = today.day;
    if (Date.parse(today.rolloverAt) <= this.#now().getTime()) {
      await this.refreshAll();
      const fresh = this.#state.today;
      if (fresh?.mySnapshot) return err('conflict', 'already_snapped');
      if (fresh) day = fresh.day;
    }
    let photo;
    try {
      photo = await preparePhoto(file, this.#photoCodec);
    } catch (e) {
      const problem = e instanceof PhotoError ? e.problem : 'unsupported';
      return err('validation', problem === 'too_big' ? 'photo_too_big' : 'photo_unsupported');
    }
    return this.#thenRefresh(this.ds.uploadSnapshot(space.id, day, photo, crypto.randomUUID()));
  }

  /**
   * Displayable links for photo files: from this device's photo cache when it has them,
   * otherwise fetched once through a signed link and kept. Paths you may not see are left out.
   */
  async photoUrls(
    paths: readonly string[],
    bucket: PhotoBucket = 'snapshots',
  ): Promise<Record<string, string>> {
    const now = this.#now().getTime();
    const out: Record<string, string> = {};
    const missing: string[] = [];
    await Promise.all(
      [...new Set(paths)].map(async (p) => {
        const key = `${bucket}/${p}`;
        const cached = await this.#photoCache.get(key);
        const signed = this.#urls.get(key);
        if (cached) out[p] = cached;
        else if (signed && now - signed.at < URL_TTL_MS) out[p] = signed.url;
        else missing.push(p);
      }),
    );
    if (missing.length) {
      const res = await this.ds.signPhotoUrls(bucket, missing);
      if (res.ok)
        await Promise.all(
          Object.entries(res.value).map(async ([p, signedUrl]) => {
            const key = `${bucket}/${p}`;
            const url = await this.#photoCache.put(key, signedUrl);
            if (url === signedUrl) this.#urls.set(key, { url, at: now });
            out[p] = url;
          }),
        );
    }
    return out;
  }

  /** "Download my data": a ZIP of everything you can see, with the original photos. */
  exportData(
    onProgress?: (p: ExportProgress) => void,
  ): Promise<Result<{ name: string; blob: Blob }>> {
    const userId = this.#state.session?.userId;
    if (!userId) return Promise.resolve(err('auth'));
    return buildExport(this.ds, userId, onProgress ? { onProgress } : {});
  }

  // ---------------------------------------------------------------------------
  // Scrapbook
  // ---------------------------------------------------------------------------

  saveEntry(input: EntryInput, id?: string): Promise<Result<ScrapbookEntry>> {
    const space = this.#state.space;
    if (!space || space.status !== 'active') return Promise.resolve(err('forbidden', 'no_space'));
    return this.#thenRefresh(
      this.ds.saveEntry(space.id, input, id ? { id } : { clientId: crypto.randomUUID() }),
    );
  }

  async deleteEntry(entry: ScrapbookEntry): Promise<Result<void>> {
    // Forget queued uploads for it.
    for (const u of this.#state.uploads.filter((x) => x.entryId === entry.id))
      this.#uploadFiles.delete(u.key);
    this.#set({
      ...this.#state,
      uploads: this.#state.uploads.filter((x) => x.entryId !== entry.id),
    });
    return this.#thenRefresh(this.ds.deleteEntry(entry));
  }

  deletePhoto(photo: ScrapbookPhoto): Promise<Result<void>> {
    return this.#thenRefresh(this.ds.deleteEntryPhoto(photo));
  }

  /**
   * Queue photos for an entry. They're resized and uploaded one at a time; each shows its own
   * status, and a failed one can be retried without redoing the rest. Returns how many were
   * queued (the rest would go over 20 photos per entry).
   */
  addPhotos(entryId: string, files: readonly (File | Blob)[]): number {
    const entry = this.#state.scrapbook.find((e) => e.id === entryId);
    const already =
      (entry?.photos.length ?? 0) + this.#state.uploads.filter((u) => u.entryId === entryId).length;
    const room = Math.max(0, MAX_ENTRY_PHOTOS - already);
    const take = files.slice(0, room);
    const items: PhotoUploadItem[] = take.map((f) => {
      const key = crypto.randomUUID();
      this.#uploadFiles.set(key, f);
      return {
        key,
        entryId,
        name: 'name' in f && typeof f.name === 'string' ? f.name : '',
        status: 'waiting',
        error: null,
      };
    });
    this.#set({ ...this.#state, uploads: [...this.#state.uploads, ...items] });
    void this.#runUploads();
    return take.length;
  }

  retryUpload(key: string): void {
    this.#patchUpload(key, { status: 'waiting', error: null });
    void this.#runUploads();
  }

  dismissUpload(key: string): void {
    this.#uploadFiles.delete(key);
    this.#set({ ...this.#state, uploads: this.#state.uploads.filter((u) => u.key !== key) });
  }

  /** Resolves when nothing is waiting to upload (for tests and "Done" buttons). */
  async uploadsSettled(): Promise<void> {
    while (this.#uploading) await this.#uploading;
  }

  #patchUpload(key: string, patch: Partial<PhotoUploadItem>): void {
    this.#set({
      ...this.#state,
      uploads: this.#state.uploads.map((u) => (u.key === key ? { ...u, ...patch } : u)),
    });
  }

  #runUploads(): Promise<void> {
    this.#uploading ??= (async () => {
      for (;;) {
        const next = this.#state.uploads.find((u) => u.status === 'waiting');
        if (!next) break;
        await this.#uploadOne(next);
      }
    })().finally(() => {
      this.#uploading = null;
    });
    return this.#uploading;
  }

  async #uploadOne(item: PhotoUploadItem): Promise<void> {
    const file = this.#uploadFiles.get(item.key);
    const space = this.#state.space;
    if (!file || !space) {
      this.dismissUpload(item.key);
      return;
    }
    this.#patchUpload(item.key, { status: 'preparing' });
    let photo;
    try {
      photo = await preparePhoto(file, this.#photoCodec);
    } catch (e) {
      const problem = e instanceof PhotoError ? e.problem : 'unsupported';
      this.#patchUpload(item.key, {
        status: 'failed',
        error: appErrorMessage(problem === 'too_big' ? 'photo_too_big' : 'photo_unsupported'),
      });
      return;
    }
    this.#patchUpload(item.key, { status: 'uploading' });
    const entry = this.#state.scrapbook.find((e) => e.id === item.entryId);
    const sort = (entry?.photos.reduce((m, p) => Math.max(m, p.sort), -1) ?? -1) + 1;
    // The upload key doubles as the photo id, so a retry lands on the same row and files.
    const res = await this.ds.addEntryPhoto(space.id, item.entryId, item.key, photo, sort);
    if (!res.ok) {
      this.#patchUpload(item.key, { status: 'failed', error: res.error.message });
      return;
    }
    this.#uploadFiles.delete(item.key);
    // Show it in the entry right away; the refresh confirms it.
    this.#set({
      ...this.#state,
      uploads: this.#state.uploads.filter((u) => u.key !== item.key),
      scrapbook: this.#state.scrapbook.map((e) =>
        e.id === item.entryId ? { ...e, photos: [...e.photos, res.value] } : e,
      ),
    });
    this.#scheduleRefresh();
  }

  /** The unsent draft for a day (kept in the cache, so a closed popup never loses text). */
  /**
   * The outbox gave up on a write that can never succeed. Clear its "waiting" state; an answer to
   * a question that has since ended goes back into today's box as a draft so the words aren't lost.
   */
  async outboxDropped(item: OutboxItem, error: AppError): Promise<void> {
    if (item.kind === 'answer') {
      const p = item.payload as AnswerPayload;
      const today = this.#state.today;
      if (error.reason === 'stale_day' && today && !today.myAnswer) {
        const draft = await this.getDraft(today.day);
        if (!draft.trim()) await this.saveDraft(today.day, p.body);
      }
      this.#set({ ...this.#state, pendingAnswer: null });
    } else if (item.kind === 'bucket') {
      const pendingBucket = this.#state.pendingBucket.filter((p) => p.id !== item.id);
      this.#set({ ...this.#state, pendingBucket });
    }
    await this.#saveSnapshot();
  }

  async getDraft(day: string): Promise<string> {
    const v = await this.cache.getValue(`draft:${day}`).catch(() => '');
    return typeof v === 'string' ? v : '';
  }

  async saveDraft(day: string, body: string): Promise<void> {
    await this.cache.setValue(`draft:${day}`, body.slice(0, 1000)).catch(() => undefined);
  }

  /** Change where the shared day rolls over (both of you see it). */
  setHomeTimezone(tz: string): Promise<Result<void>> {
    return this.#thenRefresh(this.ds.setHomeTimezone(tz));
  }

  /**
   * Add an idea at the top of the list, or a plan when it has a date. Offline, it waits in the outbox and
   * `pending` is true.
   */
  async addBucketItem(input: BucketInput): Promise<Result<{ pending: boolean }>> {
    const space = this.#state.space;
    if (!space || space.status !== 'active') return err('forbidden', 'no_space');
    const title = input.title.trim();
    if (!title || title.length > MAX_BUCKET_TITLE || input.note.length > 2000)
      return err('validation');
    const sort = sortAt(ideas(this.#state.bucket), 0);
    const clean = { title, note: input.note.trim(), dueAt: input.dueAt, sort };
    const res = await this.ds.addBucketItem(space.id, clean, crypto.randomUUID());
    if (res.ok) {
      this.#set({ ...this.#state, bucket: [...this.#state.bucket, res.value] });
      this.#scheduleRefresh();
      return ok({ pending: false });
    }
    if ((res.error.code !== 'offline' && res.error.code !== 'paused') || !this.#outbox) return res;
    const id = await this.#outbox.enqueue('bucket', {
      spaceId: space.id,
      ...clean,
    } satisfies BucketPayload);
    const pendingBucket = [...this.#state.pendingBucket, { id, title, dueAt: input.dueAt }];
    this.#set({ ...this.#state, pendingBucket });
    await this.#saveSnapshot();
    return ok({ pending: true });
  }

  /** Change an item. The list updates at once and goes back if the server says no. */
  async updateBucketItem(id: string, patch: BucketPatch): Promise<Result<BucketItem>> {
    if (patch.title !== undefined) {
      const t = patch.title.trim();
      if (!t || t.length > MAX_BUCKET_TITLE) return err('validation');
    }
    this.#patchBucketLocally(id, patch);
    const res = await this.ds.updateBucketItem(id, patch);
    if (res.ok) {
      this.#set({
        ...this.#state,
        bucket: this.#state.bucket.map((b) => (b.id === id ? res.value : b)),
      });
      this.#scheduleRefresh();
    } else await this.refreshAll();
    return res;
  }

  /** Check an item off (or back on). */
  setBucketDone(id: string, done: boolean): Promise<Result<BucketItem>> {
    return this.updateBucketItem(id, { done });
  }

  /** Remember the memory made for a checked-off item. */
  linkBucketMemory(id: string, entryId: string): Promise<Result<BucketItem>> {
    return this.updateBucketItem(id, { scrapbookEntryId: entryId });
  }

  /**
   * Put an idea at `index` among the open, undated ones (counted without the idea itself). Only the moved row changes, unless the list has run out of room between two
   * values; then the list is renumbered first.
   */
  async moveBucketItem(id: string, index: number): Promise<Result<BucketItem>> {
    const item = this.#state.bucket.find((b) => b.id === id);
    if (!item) return err('validation');
    let column = ideas(this.#state.bucket).filter((b) => b.id !== id);
    const sort = sortAt(column, index);
    const i = Math.max(0, Math.min(index, column.length));
    const neighbours = [column[i - 1]?.sort, sort, column[i]?.sort].filter(
      (n): n is number => n !== undefined,
    );
    if (needsRenumber(neighbours)) {
      for (const [n, b] of column.entries()) {
        if (b.sort === n) continue;
        const res = await this.updateBucketItem(b.id, { sort: n });
        if (!res.ok) return res;
      }
      column = ideas(this.#state.bucket).filter((b) => b.id !== id);
      return this.updateBucketItem(id, { sort: sortAt(column, index) });
    }
    return this.updateBucketItem(id, { sort });
  }

  async deleteBucketItem(id: string): Promise<Result<void>> {
    const before = this.#state.bucket;
    this.#set({ ...this.#state, bucket: before.filter((b) => b.id !== id) });
    const res = await this.ds.deleteBucketItem(id);
    if (res.ok) this.#scheduleRefresh();
    else await this.refreshAll();
    return res;
  }

  #patchBucketLocally(id: string, patch: BucketPatch): void {
    const me = this.#state.session?.userId ?? null;
    const now = this.#now().toISOString();
    this.#set({
      ...this.#state,
      bucket: this.#state.bucket.map((b) => {
        if (b.id !== id) return b;
        const next: BucketItem = {
          ...b,
          ...(patch.title !== undefined && { title: patch.title.trim() }),
          ...(patch.note !== undefined && { note: patch.note.trim() }),
          ...(patch.dueAt !== undefined && { dueAt: patch.dueAt }),
          ...(patch.sort !== undefined && { sort: patch.sort }),
          ...(patch.scrapbookEntryId !== undefined && {
            scrapbookEntryId: patch.scrapbookEntryId,
          }),
        };
        if (patch.done === true && !b.done) return { ...next, done: true, doneAt: now, doneBy: me };
        if (patch.done === false) return { ...next, done: false, doneAt: null, doneBy: null };
        return next;
      }),
    });
  }

  /** Change notification choices without touching the rest of the profile. */
  saveNotify(patch: {
    prefs?: Partial<NotifyPrefs>;
    quiet?: QuietHours;
  }): Promise<Result<Profile>> {
    const me = this.#state.me;
    if (!me) return Promise.resolve(err('auth'));
    const { userId, ...rest } = me;
    void userId;
    return this.saveProfile({
      ...rest,
      notifyPrefs: { ...DEFAULT_NOTIFY, ...me.notifyPrefs, ...patch.prefs },
      quietHours: patch.quiet ?? me.quietHours ?? DEFAULT_QUIET,
    });
  }

  createSpace(timezone: string): Promise<Result<Invite & { spaceId: string }>> {
    return this.#thenRefresh(this.ds.createSpace(timezone));
  }

  joinSpace(code: string): Promise<Result<string>> {
    return this.#thenRefresh(this.ds.joinSpace(code));
  }

  rotateInvite(): Promise<Result<Invite>> {
    return this.#thenRefresh(this.ds.rotateInvite());
  }

  leaveSpace(keepShared: boolean): Promise<Result<void>> {
    return this.#thenRefresh(this.ds.leaveSpace(keepShared));
  }

  async deleteAccount(): Promise<Result<void>> {
    const res = await this.ds.deleteAccount();
    if (res.ok) await this.#toSignedOut();
    return res;
  }

  // ---------------------------------------------------------------------------

  async #thenRefresh<T>(p: Promise<Result<T>>): Promise<Result<T>> {
    const res = await p;
    if (res.ok) await this.refreshAll();
    return res;
  }

  async #onSession(session: Session | null): Promise<void> {
    if (!session) {
      if (this.#state.status !== 'signedOut') await this.#toSignedOut();
      return;
    }
    if (session.userId === this.#state.session?.userId && this.#state.status !== 'loading') return;

    const cached = await this.cache.loadSnapshot();
    if (cached && cached.userId === session.userId) {
      this.#heartsSeenAt = cached.heartsSeenAt ?? null;
      this.#answerSeenDay = cached.answerSeenDay ?? null;
      this.#snapSeenDay = cached.snapSeenDay ?? null;
      this.#set({
        ...INITIAL,
        ...cached,
        pings: cached.pings ?? [],
        today: cached.today ?? null,
        history: cached.history ?? [],
        pendingAnswer: cached.pendingAnswer ?? null,
        snapshots: cached.snapshots ?? [],
        scrapbook: cached.scrapbook ?? [],
        bucket: cached.bucket ?? [],
        pendingBucket: cached.pendingBucket ?? [],
        status: 'ready',
        session,
      });
    } else {
      if (cached) {
        // Someone else's data on a shared PC.
        await this.cache.clear();
        await this.#photoCache.clear();
      }
      this.#heartsSeenAt = null;
      this.#answerSeenDay = null;
      this.#snapSeenDay = null;
      this.#urls.clear();
      this.#set({ ...INITIAL, status: 'loading', session });
    }
    await this.refreshAll();
  }

  async #refreshOnce(): Promise<void> {
    const session = this.#state.session;
    if (!session) return;

    const now = this.#now();
    const since = new Date(now.getTime() - DAY_MS).toISOString();
    const [profiles, space, pings] = await Promise.all([
      this.ds.listProfiles(),
      this.ds.getSpace(),
      this.ds.listPings(since),
    ]);
    if (this.#state.session?.userId !== session.userId) return; // signed out meanwhile

    // The question needs a space; ask only when there is one.
    const inSpace = space.ok && space.value !== null;
    const [today, history, snapshots, scrapbook, bucket, pokes] = inSpace
      ? await Promise.all([
          this.ds.getToday(),
          this.ds.listHistory(),
          this.ds.listSnapshots(),
          this.ds.listScrapbook(),
          this.ds.listBucket(),
          this.ds.listPokes(since),
        ])
      : [
          ok(null),
          ok([] as HistoryDay[]),
          ok([] as Snapshot[]),
          ok([] as ScrapbookEntry[]),
          ok([] as BucketItem[]),
          ok([] as Poke[]),
        ];
    if (this.#state.session?.userId !== session.userId) return;

    if (
      !profiles.ok ||
      !space.ok ||
      !pings.ok ||
      !today.ok ||
      !history.ok ||
      !snapshots.ok ||
      !scrapbook.ok ||
      !bucket.ok
    ) {
      const error =
        [profiles, space, pings, today, history, snapshots, scrapbook, bucket].find((r) => !r.ok)
          ?.error ?? null;
      if (error?.code === 'auth') {
        await this.#toSignedOut();
        return;
      }
      this.#set({
        ...this.#state,
        status: this.#state.status === 'ready' ? 'ready' : 'unavailable',
        offline: error?.code === 'offline',
        error,
      });
      return;
    }

    const me = profiles.value.find((p) => p.userId === session.userId) ?? null;
    const partner =
      profiles.value.find(
        (p) => p.userId !== session.userId && (space.value?.memberIds.includes(p.userId) ?? false),
      ) ?? null;
    const incoming = this.#newHearts(pings.value, session.userId);
    const answered = this.#partnerJustAnswered(today.value);
    const snapped = this.#partnerJustSnapped(today.value);
    // The outbox sent it (or it was answered elsewhere): no longer pending.
    const pendingAnswer =
      this.#state.pendingAnswer && !today.value?.myAnswer ? this.#state.pendingAnswer : null;
    // Offline adds the outbox has delivered show up with their client id.
    const landed = new Set(bucket.value.map((b) => b.clientId));
    const pendingBucket = this.#state.pendingBucket.filter((p) => !landed.has(p.id));
    const snapshot: SyncSnapshot = {
      userId: session.userId,
      me,
      partner,
      space: space.value,
      lastSyncAt: now.toISOString(),
      pings: pings.value,
      heartsSeenAt: this.#heartsSeenAt,
      today: today.value,
      history: history.value,
      pendingAnswer,
      answerSeenDay: this.#answerSeenDay,
      snapshots: snapshots.value,
      snapSeenDay: this.#snapSeenDay,
      scrapbook: scrapbook.value,
      bucket: bucket.value,
      pendingBucket,
    };
    await this.cache.saveSnapshot(snapshot);
    this.#set({
      ...this.#state,
      ...snapshot,
      pings: pings.value,
      // Only for fun: a failed read never holds up the rest.
      pokes: pokes.ok ? this.#unplayed(pokes.value, session.userId) : this.#state.pokes,
      recentPokes: pokes.ok
        ? pokes.value.filter((p) => p.createdAt >= since)
        : this.#state.recentPokes,
      today: today.value,
      history: history.value,
      pendingAnswer,
      snapshots: snapshots.value,
      scrapbook: scrapbook.value,
      bucket: bucket.value,
      pendingBucket,
      status: 'ready',
      offline: false,
      error: null,
    });
    if (incoming > 0) for (const l of this.#heartListeners) l({ count: incoming, from: partner });
    if (answered)
      for (const l of this.#answerListeners) l({ from: partner, yourTurn: !today.value?.myAnswer });
    if (snapped) for (const l of this.#snapListeners) l(partner);
    this.#scheduleRollover(today.value);
    this.#setRealtime(space.value?.id ?? null);
    void this.#outbox?.flush();
  }

  /** True once per day, when your partner's answer first shows up while this device runs. */
  #partnerJustAnswered(today: Today | null): boolean {
    if (!today?.partnerAnswered || this.#answerSeenDay === today.day) return false;
    const firstLoad = this.#answerSeenDay === null && this.#state.today === null;
    this.#answerSeenDay = today.day;
    // Already answered before this device looked: mark it seen without announcing.
    return !firstLoad;
  }

  /** True once per day, when your partner's snapshot first shows up while this device runs. */
  #partnerJustSnapped(today: Today | null): boolean {
    if (!today?.partnerSnapped || this.#snapSeenDay === today.day) return false;
    const firstLoad = this.#snapSeenDay === null && this.#state.today === null;
    this.#snapSeenDay = today.day;
    return !firstLoad;
  }

  /** Fetch the new question right after midnight in the home timezone. */
  #scheduleRollover(today: Today | null): void {
    if (this.#rolloverTimer) clearTimeout(this.#rolloverTimer);
    this.#rolloverTimer = null;
    if (!today) return;
    const wait = Date.parse(today.rolloverAt) - this.#now().getTime() + 2_000;
    // Timers can't wait longer than ~24.8 days; a day is far less, but guard anyway.
    if (wait > 0 && wait < 2 ** 31 - 1)
      this.#rolloverTimer = setTimeout(() => void this.refreshAll(), wait);
  }

  async #saveSnapshot(): Promise<void> {
    const s = this.#state;
    if (!s.session) return;
    await this.cache.saveSnapshot({
      userId: s.session.userId,
      me: s.me,
      partner: s.partner,
      space: s.space,
      lastSyncAt: s.lastSyncAt,
      pings: s.pings,
      heartsSeenAt: this.#heartsSeenAt,
      today: s.today,
      history: s.history,
      pendingAnswer: s.pendingAnswer,
      answerSeenDay: this.#answerSeenDay,
      snapshots: s.snapshots,
      snapSeenDay: this.#snapSeenDay,
      scrapbook: s.scrapbook,
      bucket: s.bucket,
      pendingBucket: s.pendingBucket,
    });
  }

  /**
   * Count partner hearts newer than the watermark and move it forward. The first load of a
   * session only sets the watermark, so hearts sent while this device was off aren't replayed.
   */
  #newHearts(pings: readonly Ping[], me: string): number {
    const theirs = pings.filter((p) => p.createdBy !== me);
    const newest = theirs.reduce<string | null>(
      (m, p) => (m === null || p.createdAt > m ? p.createdAt : m),
      null,
    );
    if (this.#heartsSeenAt === null) {
      this.#heartsSeenAt = newest ?? this.#now().toISOString();
      return 0;
    }
    const seen = this.#heartsSeenAt;
    const count = theirs.filter((p) => p.createdAt > seen).length;
    if (newest && newest > seen) this.#heartsSeenAt = newest;
    return count;
  }

  #setRealtime(spaceId: string | null): void {
    if (spaceId === this.#realtimeSpaceId) return;
    this.#unsubRealtime?.();
    this.#unsubRealtime = null;
    this.#realtimeSpaceId = spaceId;
    if (!spaceId) {
      if (this.#state.realtime !== 'disconnected')
        this.#set({ ...this.#state, realtime: 'disconnected' });
      return;
    }
    let wasConnected = false;
    this.#unsubRealtime = this.ds.subscribe(
      spaceId,
      () => this.#scheduleRefresh(),
      (status) => {
        this.#set({ ...this.#state, realtime: status });
        // After a reconnect, refetch everything: events may have been missed.
        if (status === 'connected' && wasConnected) void this.refreshAll();
        if (status === 'connected') wasConnected = true;
      },
    );
  }

  #scheduleRefresh(): void {
    if (this.#debounceTimer) clearTimeout(this.#debounceTimer);
    this.#debounceTimer = setTimeout(() => {
      this.#debounceTimer = null;
      void this.refreshAll();
    }, this.#debounceMs);
  }

  async #toSignedOut(): Promise<void> {
    this.#setRealtime(null);
    await this.cache.clear();
    this.#heartsSeenAt = null;
    this.#answerSeenDay = null;
    this.#snapSeenDay = null;
    this.#urls.clear();
    this.#uploadFiles.clear();
    await this.#photoCache.clear();
    if (this.#rolloverTimer) clearTimeout(this.#rolloverTimer);
    this.#rolloverTimer = null;
    this.#pokesSeen.clear();
    this.#set({ ...INITIAL, status: 'signedOut' });
  }

  #set(next: SyncState): void {
    this.#state = next;
    for (const l of this.#listeners) l(next);
  }
}
