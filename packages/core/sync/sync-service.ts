import type { SyncCache, SyncSnapshot } from '../cache/db.ts';
import type {
  DataSource,
  Answer,
  EventInput,
  HistoryDay,
  Invite,
  Ping,
  Profile,
  ProfileInput,
  RealtimeStatus,
  Session,
  Snapshot,
  Space,
  SpaceEvent,
  Today,
} from '../datasource/types.ts';
import { PhotoError, preparePhoto, type PhotoCodec } from '../images/photo.ts';
import { err, ok, type AppError, type Result } from '../errors/index.ts';
import { DEFAULT_THEME, type ProfileTheme } from '../profile/theme.ts';
import {
  DEFAULT_NOTIFY,
  DEFAULT_QUIET,
  type NotifyPrefs,
  type QuietHours,
} from '../profile/prefs.ts';
import type { Outbox, OutboxHandler } from '../outbox/outbox.ts';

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
  /** Events of the space, soonest first (past ones included; the UI decides what to show). */
  readonly events: readonly SpaceEvent[];
  /** Today's question, or null when not in a space (or not loaded yet). */
  readonly today: Today | null;
  /** Every day with a question, newest first, with the answers you may see. */
  readonly history: readonly HistoryDay[];
  /** An answer written offline: "Will send when online". */
  readonly pendingAnswer: { readonly day: string; readonly body: string } | null;
  /** Every snapshot you may see (yours, and your partner's from days you both snapped). */
  readonly snapshots: readonly Snapshot[];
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
}

/** The outbox handler that sends answers written offline. Register it under 'answer'. */
export function answerOutboxHandler(ds: DataSource): OutboxHandler {
  return (item) => {
    const p = item.payload as AnswerPayload;
    return ds.submitAnswer(p.spaceId, p.body, item.id);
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
  events: [],
  today: null,
  history: [],
  pendingAnswer: null,
  snapshots: [],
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
  readonly #answerListeners = new Set<(a: PartnerAnswered) => void>();
  #answerSeenDay: string | null = null;
  readonly #snapListeners = new Set<(from: Profile | null) => void>();
  #snapSeenDay: string | null = null;
  readonly #urls = new Map<string, { url: string; at: number }>();
  readonly #photoCodec: PhotoCodec | undefined;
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

  updatePassword(password: string) {
    return this.ds.updatePassword(password);
  }

  async signOut(scope: 'local' | 'global' = 'local'): Promise<Result<void>> {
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
    const res = await this.ds.submitAnswer(space.id, text, crypto.randomUUID());
    if (res.ok) {
      await this.refreshAll();
      return ok({ pending: false, answer: res.value });
    }
    if (res.error.code !== 'offline' || !this.#outbox) return res;
    await this.#outbox.enqueue('answer', { spaceId: space.id, body: text } satisfies AnswerPayload);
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
    let photo;
    try {
      photo = await preparePhoto(file, this.#photoCodec);
    } catch (e) {
      const problem = e instanceof PhotoError ? e.problem : 'unsupported';
      return err('validation', problem === 'too_big' ? 'photo_too_big' : 'photo_unsupported');
    }
    return this.#thenRefresh(
      this.ds.uploadSnapshot(space.id, today.day, photo, crypto.randomUUID()),
    );
  }

  /** Links for snapshot files, reused while fresh. Paths you may not see are left out. */
  async photoUrls(paths: readonly string[]): Promise<Record<string, string>> {
    const now = this.#now().getTime();
    const out: Record<string, string> = {};
    const missing: string[] = [];
    for (const p of new Set(paths)) {
      const hit = this.#urls.get(p);
      if (hit && now - hit.at < URL_TTL_MS) out[p] = hit.url;
      else missing.push(p);
    }
    if (missing.length) {
      const res = await this.ds.signSnapshotUrls(missing);
      if (res.ok)
        for (const [p, url] of Object.entries(res.value)) {
          this.#urls.set(p, { url, at: now });
          out[p] = url;
        }
    }
    return out;
  }

  /** The unsent draft for a day (kept in the cache, so a closed popup never loses text). */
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

  saveEvent(input: EventInput, id?: string): Promise<Result<SpaceEvent>> {
    const space = this.#state.space;
    if (!space) return Promise.resolve(err('forbidden', 'no_space'));
    return this.#thenRefresh(this.ds.saveEvent(space.id, input, id));
  }

  deleteEvent(id: string): Promise<Result<void>> {
    return this.#thenRefresh(this.ds.deleteEvent(id));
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
        events: cached.events ?? [],
        today: cached.today ?? null,
        history: cached.history ?? [],
        pendingAnswer: cached.pendingAnswer ?? null,
        snapshots: cached.snapshots ?? [],
        status: 'ready',
        session,
      });
    } else {
      if (cached) await this.cache.clear(); // someone else's data on a shared PC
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
    const [profiles, space, pings, events] = await Promise.all([
      this.ds.listProfiles(),
      this.ds.getSpace(),
      this.ds.listPings(since),
      this.ds.listEvents(),
    ]);
    if (this.#state.session?.userId !== session.userId) return; // signed out meanwhile

    // The question needs a space; ask only when there is one.
    const inSpace = space.ok && space.value !== null;
    const [today, history, snapshots] = inSpace
      ? await Promise.all([this.ds.getToday(), this.ds.listHistory(), this.ds.listSnapshots()])
      : [ok(null), ok([] as HistoryDay[]), ok([] as Snapshot[])];
    if (this.#state.session?.userId !== session.userId) return;

    if (
      !profiles.ok ||
      !space.ok ||
      !pings.ok ||
      !events.ok ||
      !today.ok ||
      !history.ok ||
      !snapshots.ok
    ) {
      const error =
        [profiles, space, pings, events, today, history, snapshots].find((r) => !r.ok)?.error ??
        null;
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
    const snapshot: SyncSnapshot = {
      userId: session.userId,
      me,
      partner,
      space: space.value,
      lastSyncAt: now.toISOString(),
      pings: pings.value,
      events: events.value,
      heartsSeenAt: this.#heartsSeenAt,
      today: today.value,
      history: history.value,
      pendingAnswer,
      answerSeenDay: this.#answerSeenDay,
      snapshots: snapshots.value,
      snapSeenDay: this.#snapSeenDay,
    };
    await this.cache.saveSnapshot(snapshot);
    this.#set({
      ...this.#state,
      ...snapshot,
      pings: pings.value,
      events: events.value,
      today: today.value,
      history: history.value,
      pendingAnswer,
      snapshots: snapshots.value,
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
      events: s.events,
      heartsSeenAt: this.#heartsSeenAt,
      today: s.today,
      history: s.history,
      pendingAnswer: s.pendingAnswer,
      answerSeenDay: this.#answerSeenDay,
      snapshots: s.snapshots,
      snapSeenDay: this.#snapSeenDay,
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
    if (this.#rolloverTimer) clearTimeout(this.#rolloverTimer);
    this.#rolloverTimer = null;
    this.#set({ ...INITIAL, status: 'signedOut' });
  }

  #set(next: SyncState): void {
    this.#state = next;
    for (const l of this.#listeners) l(next);
  }
}
