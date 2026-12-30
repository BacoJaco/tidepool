import {
  createClient,
  type Session as SbSession,
  type SupabaseClient,
  type SupportedStorage,
} from '@supabase/supabase-js';
import {
  attempt,
  err,
  ok,
  PAUSED_STATUS,
  SERVER_PAUSED,
  toAppError,
  type Result,
} from '../errors/index.ts';
import { parseNotifyPrefs, parseQuietHours } from '../profile/prefs.ts';
import { parseTheme } from '../profile/theme.ts';
import type { Database, Json } from '../types/db.ts';
import type {
  Avatar,
  Answer,
  DataSource,
  HistoryDay,
  Invite,
  Ping,
  Poke,
  PokeKind,
  Prompt,
  Profile,
  ProfileInput,
  RealtimeStatus,
  EntryInput,
  PhotoBucket,
  PhotoUpload,
  ScrapbookEntry,
  ScrapbookPhoto,
  Session,
  Snapshot,
  Space,
  Today,
  BucketCategory,
  BucketInput,
  BucketItem,
  BucketPatch,
  PushSubscriptionInput,
} from './types.ts';
import { BUCKET_CATEGORIES } from './types.ts';

export interface SupabaseDataSourceOptions {
  url: string;
  anonKey: string;
  /** Where the session is persisted. Desktop passes the Credential Manager adapter. */
  storage?: SupportedStorage;
  /** Base URL of the phone app, for email confirmation and password-reset links. */
  appUrl?: string;
  /** Pick up sessions from auth redirect URLs (phone only). */
  detectSessionInUrl?: boolean;
}

/** Fixed storage key so the desktop secure store can allow-list it. */
export const AUTH_STORAGE_KEY = 'tidepool.auth';

type ProfileRow = Database['public']['Tables']['profiles']['Row'];
type PingRow = Database['public']['Tables']['pings']['Row'];

type AnswerRow = Database['public']['Tables']['prompt_answers']['Row'];

const toAnswer = (r: Pick<AnswerRow, 'id' | 'created_by' | 'body' | 'created_at'>): Answer => ({
  id: r.id,
  createdBy: r.created_by,
  body: r.body,
  createdAt: r.created_at,
});

type SnapshotRow = Database['public']['Tables']['snapshots']['Row'];

const toSnapshot = (
  r: Pick<
    SnapshotRow,
    'id' | 'created_by' | 'storage_path' | 'thumb_path' | 'width' | 'height' | 'created_at'
  > & {
    day?: string;
  },
  day: string,
): Snapshot => ({
  id: r.id,
  day: r.day ?? day,
  createdBy: r.created_by,
  storagePath: r.storage_path,
  thumbPath: r.thumb_path,
  width: r.width,
  height: r.height,
  createdAt: r.created_at,
});

interface TodayJson {
  day: string;
  prompt: Prompt | null;
  my_answer: AnswerRow | null;
  partner_answer: AnswerRow | null;
  partner_answered: boolean;
  my_snapshot: SnapshotRow | null;
  partner_snapshot: SnapshotRow | null;
  partner_snapped: boolean;
  rollover_at: string;
}

const SNAPSHOT_BUCKET = 'snapshots';
const SCRAPBOOK_BUCKET = 'scrapbook';

type EntryRow = Database['public']['Tables']['scrapbook_entries']['Row'];
type PhotoRow = Database['public']['Tables']['scrapbook_photos']['Row'];

const toPhoto = (r: PhotoRow): ScrapbookPhoto => ({
  id: r.id,
  entryId: r.entry_id,
  createdBy: r.created_by,
  storagePath: r.storage_path,
  thumbPath: r.thumb_path,
  width: r.width,
  height: r.height,
  sort: r.sort,
});

const toEntry = (r: EntryRow & { scrapbook_photos?: PhotoRow[] | null }): ScrapbookEntry => ({
  id: r.id,
  createdBy: r.created_by,
  happenedOn: r.happened_on,
  title: r.title ?? '',
  note: r.note ?? '',
  tags: r.tags,
  createdAt: r.created_at,
  photos: (r.scrapbook_photos ?? [])
    .map(toPhoto)
    .sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id)),
});

type BucketRow = Database['public']['Tables']['bucket_items']['Row'];

const toBucket = (r: BucketRow): BucketItem => ({
  id: r.id,
  createdBy: r.created_by,
  title: r.title,
  note: r.note ?? '',
  category: (BUCKET_CATEGORIES as readonly string[]).includes(r.category)
    ? (r.category as BucketCategory)
    : 'someday',
  done: r.done,
  doneAt: r.done_at,
  doneBy: r.done_by,
  scrapbookEntryId: r.scrapbook_entry_id,
  dueAt: r.due_at,
  sort: r.sort,
  createdAt: r.created_at,
  clientId: r.client_id,
});

const toPing = (r: PingRow): Ping => ({
  id: r.id,
  createdBy: r.created_by,
  createdAt: r.created_at,
});

const REALTIME_TABLES = [
  'space_members',
  'profiles',
  'daily_prompts',
  'prompt_answers',
  'snapshots',
  'pings',
  'pokes',
  'scrapbook_entries',
  'scrapbook_photos',
  'bucket_items',
] as const;

/** Tables whose rows carry no space_id; RLS alone limits which changes are delivered. */
const UNFILTERED_TABLES = new Set<string>(['profiles']);

const hhmm = (t: string | null): string | null => (t ? t.slice(0, 5) : null);

function toProfile(r: ProfileRow): Profile {
  return {
    userId: r.user_id,
    displayName: r.display_name,
    avatarId: r.avatar_id,
    timezone: r.timezone,
    cityLabel: r.city_label,
    lat: r.lat,
    lon: r.lon,
    sleepStart: hhmm(r.sleep_start),
    sleepEnd: hhmm(r.sleep_end),
    tempUnit: r.temp_unit === 'C' ? 'C' : 'F',
    theme: parseTheme(r.theme),
    notifyPrefs: parseNotifyPrefs(r.notify_prefs),
    quietHours: parseQuietHours(r.quiet_hours),
    birthday: r.birthday,
  };
}

function toSession(s: SbSession | null): Session | null {
  return s ? { userId: s.user.id, email: s.user.email ?? '' } : null;
}

type SbResult = { data: unknown; error: unknown };

/** Throw supabase-js `{ error }` results so `attempt` maps them in one place. */
function unwrap<R extends SbResult>(res: R): Exclude<R['data'], null> {
  if (res.error) throw res.error;
  if (res.data === null) throw { code: 'no_rows' };
  return res.data as Exclude<R['data'], null>;
}

/** Like unwrap, for calls where "no data" is a valid answer. */
function unwrapMaybe<R extends SbResult>(res: R): R['data'] {
  if (res.error) throw res.error;
  return res.data;
}

/** fetch, except a paused project (HTTP 540) becomes an error every client reports as `paused`. */
export const pausedAwareFetch: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  if (res.status === PAUSED_STATUS) throw new Error(SERVER_PAUSED);
  return res;
};

export class SupabaseDataSource implements DataSource {
  /** Exposed for integration tests and future features; UI code must not use it. */
  readonly client: SupabaseClient<Database>;
  readonly #appUrl: string | undefined;

  constructor(opts: SupabaseDataSourceOptions) {
    this.#appUrl = opts.appUrl?.replace(/\/+$/, '');
    this.client = createClient<Database>(opts.url, opts.anonKey, {
      global: { fetch: pausedAwareFetch },
      auth: {
        storageKey: AUTH_STORAGE_KEY,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: opts.detectSessionInUrl ?? false,
        flowType: 'pkce',
        ...(opts.storage ? { storage: opts.storage } : {}),
      },
    });
  }

  // ---------------------------------------------------------------------------
  // Auth
  // ---------------------------------------------------------------------------

  async getSession(): Promise<Session | null> {
    const { data } = await this.client.auth.getSession();
    return toSession(data.session);
  }

  onAuthChange(listener: (session: Session | null) => void): () => void {
    const { data } = this.client.auth.onAuthStateChange((_event, session) => {
      // Defer: calling supabase methods inside this callback can deadlock the auth lock.
      setTimeout(() => listener(toSession(session)), 0);
    });
    return () => data.subscription.unsubscribe();
  }

  signUp(email: string, password: string) {
    return attempt(async () => {
      const data = unwrap(
        await this.client.auth.signUp({
          email,
          password,
          ...(this.#appUrl ? { options: { emailRedirectTo: this.#appUrl } } : {}),
        }),
      );
      return { needsConfirmation: data.session === null };
    });
  }

  signIn(email: string, password: string): Promise<Result<Session>> {
    return attempt(async () => {
      const data = unwrap(await this.client.auth.signInWithPassword({ email, password }));
      const session = toSession(data.session);
      if (!session) throw { code: 'invalid_credentials' };
      return session;
    });
  }

  signOut(scope: 'local' | 'global') {
    return attempt(async () => {
      const { error } = await this.client.auth.signOut({ scope });
      if (error) throw error;
    });
  }

  requestPasswordReset(email: string) {
    return attempt(async () => {
      const { error } = await this.client.auth.resetPasswordForEmail(
        email,
        this.#appUrl ? { redirectTo: `${this.#appUrl}/reset` } : {},
      );
      if (error) throw error;
    });
  }

  verifyRecoveryLink(tokenHash: string) {
    return attempt(async () => {
      const { error } = await this.client.auth.verifyOtp({
        token_hash: tokenHash,
        type: 'recovery',
      });
      if (error) throw error;
    });
  }

  updatePassword(password: string) {
    return attempt(async () => {
      const { error } = await this.client.auth.updateUser({ password });
      if (error) throw error;
    });
  }

  // ---------------------------------------------------------------------------
  // Catalog and profiles
  // ---------------------------------------------------------------------------

  listAvatars(): Promise<Result<Avatar[]>> {
    return attempt(async () => {
      const rows = unwrap(await this.client.from('avatars').select('id, label, default_theme'));
      return rows.map((r) => ({ id: r.id, label: r.label, defaultTheme: r.default_theme }));
    });
  }

  listProfiles(): Promise<Result<Profile[]>> {
    return attempt(async () => {
      const rows = unwrap(await this.client.from('profiles').select('*'));
      return rows.map(toProfile);
    });
  }

  async saveProfile(input: ProfileInput): Promise<Result<Profile>> {
    const session = await this.getSession();
    if (!session) return err('auth');
    return attempt(async () => {
      const row = unwrap(
        await this.client
          .from('profiles')
          .upsert(
            {
              user_id: session.userId,
              display_name: input.displayName.trim(),
              avatar_id: input.avatarId,
              timezone: input.timezone,
              city_label: input.cityLabel,
              // Rounded again by the column type (numeric(5,2)); never more precise than ~1 km.
              lat: input.lat === null ? null : Math.round(input.lat * 100) / 100,
              lon: input.lon === null ? null : Math.round(input.lon * 100) / 100,
              sleep_start: input.sleepStart,
              sleep_end: input.sleepEnd,
              temp_unit: input.tempUnit,
              // A plain JSON copy: the theme's readonly lists and records aren't `Json` to the type checker.
              ...(input.theme
                ? {
                    theme: JSON.parse(JSON.stringify(parseTheme(input.theme))) as {
                      [k: string]: Json;
                    },
                  }
                : {}),
              ...(input.notifyPrefs ? { notify_prefs: { ...input.notifyPrefs } } : {}),
              ...(input.quietHours ? { quiet_hours: { ...input.quietHours } } : {}),
            },
            { onConflict: 'user_id' },
          )
          .select('*')
          .single(),
      );
      return toProfile(row);
    });
  }

  // ---------------------------------------------------------------------------
  // Space
  // ---------------------------------------------------------------------------

  getSpace(): Promise<Result<Space | null>> {
    return attempt(async () => {
      const row = unwrapMaybe(
        await this.client
          .from('spaces')
          .select(
            'id, home_timezone, status, invite_code, invite_expires_at, space_members(user_id)',
          )
          .maybeSingle(),
      );
      if (!row) return null;
      return {
        id: row.id,
        homeTimezone: row.home_timezone,
        status: row.status === 'dissolved' ? 'dissolved' : 'active',
        inviteCode: row.invite_code,
        inviteExpiresAt: row.invite_expires_at,
        memberIds: row.space_members.map((m) => m.user_id),
      };
    });
  }

  createSpace(timezone: string) {
    return attempt(async () => {
      const row = unwrap(await this.client.rpc('create_space', { tz: timezone }).single());
      return {
        spaceId: row.space_id,
        inviteCode: row.invite_code,
        inviteExpiresAt: row.invite_expires_at,
      };
    });
  }

  async joinSpace(code: string): Promise<Result<string>> {
    const res = await attempt(async () =>
      unwrapMaybe(await this.client.rpc('join_space', { code })),
    );
    if (!res.ok) return res;
    return res.value ? ok(res.value) : err('validation', 'invalid_code');
  }

  rotateInvite(): Promise<Result<Invite>> {
    return attempt(async () => {
      const row = unwrap(await this.client.rpc('rotate_invite').single());
      return { inviteCode: row.invite_code, inviteExpiresAt: row.invite_expires_at };
    });
  }

  leaveSpace(keepShared: boolean) {
    return attempt(async () => {
      unwrapMaybe(await this.client.rpc('leave_space', { keep_shared: keepShared }));
    });
  }

  async deleteAccount(): Promise<Result<void>> {
    const { error } = await this.client.functions.invoke('delete-account', { method: 'POST' });
    if (error) {
      const status = (error as { context?: { status?: number } }).context?.status;
      return { ok: false, error: status ? toAppError({ status }) : toAppError(error) };
    }
    // The server already revoked every session; clear this device too.
    await this.client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    return ok(undefined);
  }

  // ---------------------------------------------------------------------------
  // Daily question
  // ---------------------------------------------------------------------------

  getToday(): Promise<Result<Today>> {
    return attempt(async () => {
      const t = unwrap(await this.client.rpc('get_or_create_today')) as unknown as TodayJson;
      return {
        day: t.day,
        prompt: t.prompt,
        myAnswer: t.my_answer ? toAnswer(t.my_answer) : null,
        partnerAnswer: t.partner_answer ? toAnswer(t.partner_answer) : null,
        partnerAnswered: t.partner_answered,
        rolloverAt: new Date(t.rollover_at).toISOString(),
        mySnapshot: t.my_snapshot ? toSnapshot(t.my_snapshot, t.day) : null,
        partnerSnapshot: t.partner_snapshot ? toSnapshot(t.partner_snapshot, t.day) : null,
        partnerSnapped: t.partner_snapped,
      };
    });
  }

  async submitAnswer(
    spaceId: string,
    body: string,
    clientId: string,
    day?: string,
  ): Promise<Result<Answer>> {
    const res = await attempt(async () =>
      toAnswer(
        unwrap(
          await this.client
            .from('prompt_answers')
            // The server stamps the day and the author.
            .insert({
              space_id: spaceId,
              body: body.trim(),
              client_id: clientId,
              // 1970-01-01 means "today, whatever that is"; a real day is checked by the server.
              day: day ?? '1970-01-01',
            })
            .select('*')
            .single(),
        ),
      ),
    );
    if (res.ok || res.error.code !== 'conflict') return res;
    // A retry of this same answer: hand back the stored one. Otherwise you'd already answered.
    const again = await attempt(async () =>
      unwrap(
        await this.client
          .from('prompt_answers')
          .select('*')
          .eq('space_id', spaceId)
          .eq('client_id', clientId)
          .limit(1),
      ),
    );
    if (!again.ok) return again;
    const row = again.value[0];
    return row ? ok(toAnswer(row)) : err('conflict', 'already_answered');
  }

  listHistory(): Promise<Result<HistoryDay[]>> {
    return attempt(async () => {
      const [days, answers] = await Promise.all([
        this.client
          .from('daily_prompts')
          .select('day, prompts (id, text, category)')
          .order('day', { ascending: false })
          .limit(730),
        this.client
          .from('prompt_answers')
          .select('id, day, created_by, body, created_at')
          .order('created_at', { ascending: true })
          .limit(1500),
      ]);
      const byDay = new Map<string, Answer[]>();
      for (const a of unwrap(answers)) {
        const list = byDay.get(a.day) ?? [];
        list.push(toAnswer(a));
        byDay.set(a.day, list);
      }
      return unwrap(days).flatMap((d): HistoryDay[] => {
        const p = d.prompts as Prompt | Prompt[] | null;
        const prompt = Array.isArray(p) ? p[0] : p;
        return prompt ? [{ day: d.day, prompt, answers: byDay.get(d.day) ?? [] }] : [];
      });
    });
  }

  async uploadSnapshot(
    spaceId: string,
    day: string,
    photo: PhotoUpload,
    clientId: string,
  ): Promise<Result<Snapshot>> {
    const session = await this.getSession();
    if (!session) return err('auth');
    const base = `${spaceId}/${day}/${session.userId}`;
    const storage = this.client.storage.from(SNAPSHOT_BUCKET);
    for (const [path, blob] of [
      [`${base}.jpg`, photo.full],
      [`${base}_thumb.jpg`, photo.thumb],
    ] as const) {
      const { error } = await storage.upload(path, blob, {
        contentType: 'image/jpeg',
        cacheControl: '31536000',
        upsert: false,
      });
      // Already there from an earlier try: the policy only lets you write your own file.
      const status = (error as { statusCode?: string | number } | null)?.statusCode;
      if (error && String(status) !== '409') return { ok: false, error: toAppError(error) };
    }
    const res = await attempt(async () =>
      toSnapshot(
        unwrap(
          await this.client
            .from('snapshots')
            .insert({
              space_id: spaceId,
              day, // the server stamps the real day; the storage policy already checked it
              storage_path: `${base}.jpg`,
              thumb_path: `${base}_thumb.jpg`,
              width: photo.width,
              height: photo.height,
              client_id: clientId,
            })
            .select('*')
            .single(),
        ),
        day,
      ),
    );
    if (res.ok || res.error.code !== 'conflict') return res;
    return attempt(async () => {
      const row = unwrap(
        await this.client
          .from('snapshots')
          .select('*')
          .eq('created_by', session.userId)
          .eq('day', day)
          .single(),
      );
      return toSnapshot(row, day);
    });
  }

  listSnapshots(): Promise<Result<Snapshot[]>> {
    return attempt(async () => {
      const rows = unwrap(
        await this.client
          .from('snapshots')
          .select('*')
          .order('day', { ascending: false })
          .limit(1500),
      );
      return rows.map((r) => toSnapshot(r, r.day));
    });
  }

  signPhotoUrls(
    bucket: PhotoBucket,
    paths: readonly string[],
  ): Promise<Result<Record<string, string>>> {
    return attempt(async () => {
      if (paths.length === 0) return {};
      const { data, error } = await this.client.storage
        .from(bucket)
        .createSignedUrls([...paths], 3600);
      if (error) throw error;
      const out: Record<string, string> = {};
      for (const d of data ?? []) if (d.path && d.signedUrl && !d.error) out[d.path] = d.signedUrl;
      return out;
    });
  }

  listScrapbook(): Promise<Result<ScrapbookEntry[]>> {
    return attempt(async () => {
      const rows = unwrap(
        await this.client
          .from('scrapbook_entries')
          .select('*, scrapbook_photos (*)')
          .order('happened_on', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(2000),
      );
      return rows.map((r) => toEntry(r as EntryRow & { scrapbook_photos: PhotoRow[] }));
    });
  }

  async saveEntry(
    spaceId: string,
    input: EntryInput,
    opts: { id?: string; clientId?: string },
  ): Promise<Result<ScrapbookEntry>> {
    const values = {
      happened_on: input.happenedOn,
      title: input.title.trim() || null,
      note: input.note.trim() || null,
      tags: [...input.tags],
    };
    const res = await attempt(async () => {
      const row = unwrap(
        opts.id
          ? await this.client
              .from('scrapbook_entries')
              .update(values)
              .eq('id', opts.id)
              .select('*, scrapbook_photos (*)')
              .single()
          : await this.client
              .from('scrapbook_entries')
              .insert({ ...values, space_id: spaceId, client_id: opts.clientId ?? null })
              .select('*, scrapbook_photos (*)')
              .single(),
      );
      return toEntry(row as EntryRow & { scrapbook_photos: PhotoRow[] });
    });
    if (res.ok || res.error.code !== 'conflict' || !opts.clientId) return res;
    // A retry after a lost reply: hand back the entry that already landed.
    return attempt(async () =>
      toEntry(
        unwrap(
          await this.client
            .from('scrapbook_entries')
            .select('*, scrapbook_photos (*)')
            .eq('client_id', opts.clientId!)
            .single(),
        ) as EntryRow & { scrapbook_photos: PhotoRow[] },
      ),
    );
  }

  async deleteEntry(entry: ScrapbookEntry): Promise<Result<void>> {
    const res = await attempt(async () => {
      unwrapMaybe(await this.client.from('scrapbook_entries').delete().eq('id', entry.id));
    });
    if (!res.ok) return res;
    // Rows are gone (their files are queued for server cleanup too); remove the files now.
    const paths = entry.photos.flatMap((p) => [p.storagePath, p.thumbPath]);
    if (paths.length) await this.client.storage.from(SCRAPBOOK_BUCKET).remove(paths);
    return ok(undefined);
  }

  async addEntryPhoto(
    spaceId: string,
    entryId: string,
    photoId: string,
    photo: PhotoUpload,
    sort: number,
  ): Promise<Result<ScrapbookPhoto>> {
    const base = `${spaceId}/${entryId}/${photoId}`;
    const storage = this.client.storage.from(SCRAPBOOK_BUCKET);
    for (const [path, blob] of [
      [`${base}.jpg`, photo.full],
      [`${base}_thumb.jpg`, photo.thumb],
    ] as const) {
      const { error } = await storage.upload(path, blob, {
        contentType: 'image/jpeg',
        cacheControl: '31536000',
        upsert: false,
      });
      const status = (error as { statusCode?: string | number } | null)?.statusCode;
      if (error && String(status) !== '409') return { ok: false, error: toAppError(error) };
    }
    const res = await attempt(async () =>
      toPhoto(
        unwrap(
          await this.client
            .from('scrapbook_photos')
            .insert({
              id: photoId,
              entry_id: entryId,
              space_id: spaceId,
              storage_path: `${base}.jpg`,
              thumb_path: `${base}_thumb.jpg`,
              width: photo.width,
              height: photo.height,
              sort,
            })
            .select('*')
            .single(),
        ),
      ),
    );
    if (res.ok || res.error.code !== 'conflict') return res;
    return attempt(async () =>
      toPhoto(
        unwrap(await this.client.from('scrapbook_photos').select('*').eq('id', photoId).single()),
      ),
    );
  }

  async deleteEntryPhoto(photo: ScrapbookPhoto): Promise<Result<void>> {
    const res = await attempt(async () => {
      unwrapMaybe(await this.client.from('scrapbook_photos').delete().eq('id', photo.id));
    });
    if (!res.ok) return res;
    await this.client.storage.from(SCRAPBOOK_BUCKET).remove([photo.storagePath, photo.thumbPath]);
    return ok(undefined);
  }

  setHomeTimezone(tz: string): Promise<Result<void>> {
    return attempt(async () => {
      unwrapMaybe(await this.client.rpc('set_home_timezone', { tz }));
    });
  }

  // ---------------------------------------------------------------------------
  // Hearts (RLS limits both to your space; triggers stamp sender and space)
  // ---------------------------------------------------------------------------

  listPings(since: string): Promise<Result<Ping[]>> {
    return attempt(async () => {
      const rows = unwrap(
        await this.client
          .from('pings')
          .select('*')
          .gte('created_at', since)
          .order('created_at', { ascending: true })
          .limit(1000),
      );
      return rows.map(toPing);
    });
  }

  async sendPing(spaceId: string, clientId: string): Promise<Result<Ping>> {
    const res = await attempt(async () => {
      const row = unwrap(
        await this.client
          .from('pings')
          .insert({ space_id: spaceId, client_id: clientId })
          .select('*')
          .single(),
      );
      return toPing(row);
    });
    if (res.ok || res.error.code !== 'conflict') return res;
    // Already sent (a retry after a lost reply): return the stored heart.
    return attempt(async () => {
      const row = unwrap(
        await this.client.from('pings').select('*').eq('client_id', clientId).single(),
      );
      return toPing(row);
    });
  }

  listPokes(since: string): Promise<Result<Poke[]>> {
    return attempt(async () => {
      const rows = unwrap(
        await this.client
          .from('pokes')
          .select('id, kind, created_by, created_at, seen_at')
          .or(`seen_at.is.null,created_at.gte.${since}`)
          // The newest matter most, should there ever be more than this.
          .order('created_at', { ascending: false })
          .limit(1000),
      );
      return rows.reverse().map((r) => ({
        id: r.id,
        kind: r.kind === 'kiss' ? 'kiss' : 'hit',
        createdBy: r.created_by,
        createdAt: r.created_at,
        seen: r.seen_at !== null,
      }));
    });
  }

  async sendPoke(spaceId: string, kind: PokeKind, clientId: string): Promise<Result<void>> {
    const res = await attempt(async () => {
      unwrapMaybe(
        await this.client.from('pokes').insert({ space_id: spaceId, kind, client_id: clientId }),
      );
    });
    // Already sent (a retry after a lost reply).
    return !res.ok && res.error.code === 'conflict' ? ok(undefined) : res;
  }

  markPokesSeen(ids: readonly string[]): Promise<Result<void>> {
    return attempt(async () => {
      // In small groups: the ids go in the address, which has a length limit.
      for (let i = 0; i < ids.length; i += 50)
        unwrapMaybe(
          await this.client
            .from('pokes')
            .update({ seen_at: new Date().toISOString() })
            .in('id', ids.slice(i, i + 50)),
        );
    });
  }

  listBucket(): Promise<Result<BucketItem[]>> {
    return attempt(async () => {
      const rows = unwrap(
        await this.client
          .from('bucket_items')
          .select('*')
          .order('category')
          .order('sort')
          .order('created_at')
          .limit(2000),
      );
      return rows.map(toBucket);
    });
  }

  async addBucketItem(
    spaceId: string,
    input: BucketInput & { sort: number },
    clientId: string,
  ): Promise<Result<BucketItem>> {
    const res = await attempt(async () =>
      toBucket(
        unwrap(
          await this.client
            .from('bucket_items')
            .insert({
              space_id: spaceId,
              client_id: clientId,
              title: input.title.trim(),
              note: input.note.trim() || null,
              due_at: input.dueAt,
              sort: input.sort,
            })
            .select('*')
            .single(),
        ),
      ),
    );
    if (res.ok || res.error.code !== 'conflict') return res;
    // A retry after a lost reply: hand back the item that already landed.
    return attempt(async () =>
      toBucket(
        unwrap(
          await this.client.from('bucket_items').select('*').eq('client_id', clientId).single(),
        ),
      ),
    );
  }

  updateBucketItem(id: string, patch: BucketPatch): Promise<Result<BucketItem>> {
    const values: Database['public']['Tables']['bucket_items']['Update'] = {};
    if (patch.title !== undefined) values.title = patch.title.trim();
    if (patch.note !== undefined) values.note = patch.note.trim() || null;
    if (patch.dueAt !== undefined) values.due_at = patch.dueAt;
    if (patch.sort !== undefined) values.sort = patch.sort;
    if (patch.done !== undefined) values.done = patch.done;
    if (patch.scrapbookEntryId !== undefined) values.scrapbook_entry_id = patch.scrapbookEntryId;
    return attempt(async () =>
      toBucket(
        unwrap(
          await this.client.from('bucket_items').update(values).eq('id', id).select('*').single(),
        ),
      ),
    );
  }

  deleteBucketItem(id: string): Promise<Result<void>> {
    return attempt(async () => {
      unwrapMaybe(await this.client.from('bucket_items').delete().eq('id', id));
    });
  }

  savePushSubscription(sub: PushSubscriptionInput): Promise<Result<void>> {
    return attempt(async () => {
      // Through an RPC: the endpoint may still be registered to whoever used this phone before.
      unwrapMaybe(
        await this.client.rpc('save_push_subscription', {
          sub_endpoint: sub.endpoint,
          sub_p256dh: sub.p256dh,
          sub_auth: sub.auth,
          sub_user_agent: sub.userAgent.slice(0, 300),
        }),
      );
    });
  }

  deletePushSubscription(endpoint: string): Promise<Result<void>> {
    return attempt(async () => {
      unwrapMaybe(await this.client.from('push_subscriptions').delete().eq('endpoint', endpoint));
    });
  }

  // ---------------------------------------------------------------------------
  // Realtime
  // ---------------------------------------------------------------------------

  subscribe(
    spaceId: string,
    onChange: (table: string) => void,
    onStatus: (status: RealtimeStatus) => void,
  ): () => void {
    const channel = this.client.channel(`space:${spaceId}`);
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'spaces', filter: `id=eq.${spaceId}` },
      () => onChange('spaces'),
    );
    for (const table of REALTIME_TABLES) {
      channel.on(
        'postgres_changes',
        UNFILTERED_TABLES.has(table)
          ? { event: '*', schema: 'public', table }
          : { event: '*', schema: 'public', table, filter: `space_id=eq.${spaceId}` },
        () => onChange(table),
      );
    }
    channel.subscribe((status) => {
      onStatus(status === 'SUBSCRIBED' ? 'connected' : 'disconnected');
    });
    return () => {
      void this.client.removeChannel(channel);
    };
  }
}
