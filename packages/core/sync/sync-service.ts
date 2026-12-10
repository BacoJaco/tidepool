import type { SyncCache, SyncSnapshot } from '../cache/db.ts';
import type {
  DataSource,
  EventInput,
  Invite,
  Ping,
  Profile,
  ProfileInput,
  RealtimeStatus,
  Session,
  Space,
  SpaceEvent,
} from '../datasource/types.ts';
import { err, ok, type AppError, type Result } from '../errors/index.ts';
import { DEFAULT_THEME, type ProfileTheme } from '../profile/theme.ts';
import {
  DEFAULT_NOTIFY,
  DEFAULT_QUIET,
  type NotifyPrefs,
  type QuietHours,
} from '../profile/prefs.ts';
import type { Outbox } from '../outbox/outbox.ts';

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
};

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
    this.#safetyTimer = this.#debounceTimer = null;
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
      this.#set({
        ...INITIAL,
        ...cached,
        pings: cached.pings ?? [],
        events: cached.events ?? [],
        status: 'ready',
        session,
      });
    } else {
      if (cached) await this.cache.clear(); // someone else's data on a shared PC
      this.#heartsSeenAt = null;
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

    if (!profiles.ok || !space.ok || !pings.ok || !events.ok) {
      const error = [profiles, space, pings, events].find((r) => !r.ok)?.error ?? null;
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
    const snapshot: SyncSnapshot = {
      userId: session.userId,
      me,
      partner,
      space: space.value,
      lastSyncAt: now.toISOString(),
      pings: pings.value,
      events: events.value,
      heartsSeenAt: this.#heartsSeenAt,
    };
    await this.cache.saveSnapshot(snapshot);
    this.#set({
      ...this.#state,
      ...snapshot,
      pings: pings.value,
      events: events.value,
      status: 'ready',
      offline: false,
      error: null,
    });
    if (incoming > 0) for (const l of this.#heartListeners) l({ count: incoming, from: partner });
    this.#setRealtime(space.value?.id ?? null);
    void this.#outbox?.flush();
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
    this.#set({ ...INITIAL, status: 'signedOut' });
  }

  #set(next: SyncState): void {
    this.#state = next;
    for (const l of this.#listeners) l(next);
  }
}
