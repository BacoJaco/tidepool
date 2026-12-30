// In-memory DataSource for unit tests and for running the UI without a backend
// (`VITE_FAKE_BACKEND=1`). It mimics the server's rules closely enough for UI work; the real
// rules live in Postgres and are tested with pgTAP.

import { err, ok, type Result } from '../errors/index.ts';
import { DEFAULT_NOTIFY, DEFAULT_QUIET } from '../profile/prefs.ts';
import { DEFAULT_THEME } from '../profile/theme.ts';
import type {
  Answer,
  Avatar,
  DataSource,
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
  PhotoUpload,
  ScrapbookEntry,
  ScrapbookPhoto,
  Session,
  Snapshot,
  Space,
  Today,
} from './types.ts';
import type { Prompt } from './types.ts';
import { MAX_BUCKET_TITLE, MAX_ENTRY_PHOTOS, MAX_TAGS } from './types.ts';
import type { BucketInput, BucketItem, BucketPatch, PushSubscriptionInput } from './types.ts';

interface FakeUser {
  id: string;
  email: string;
  password: string;
}

interface FakeSpace {
  id: string;
  homeTimezone: string;
  status: 'active' | 'dissolved';
  inviteCode: string | null;
  inviteExpiresAt: string | null;
  memberIds: string[];
}

/** Shared "server" state; several FakeDataSource instances can act as different users. */
export class FakeServer {
  /** Demo mode: a pretend partner joins a few seconds after you create a space. */
  autoPartnerMs: number | null = null;
  users: FakeUser[] = [];
  profiles = new Map<string, Profile>();
  /** Demo mode: the pretend partner sends a heart this often (ms). */
  demoHeartMs: number | null = null;
  spaces: FakeSpace[] = [];
  pings: (Ping & { spaceId: string; clientId: string | null })[] = [];
  pokes: (Omit<Poke, 'seen'> & { spaceId: string; clientId: string; seen: boolean })[] = [];
  /** Demo mode: the pretend partner hits or kisses back this long after you do (ms). */
  demoPokeBackMs: number | null = null;
  demoPokeTimer: ReturnType<typeof setTimeout> | null = null;
  /** Demo mode: the pretend partner answers today's question this long after pairing (ms). */
  demoAnswerMs: number | null = null;
  dailyPrompts: { spaceId: string; day: string; promptId: number }[] = [];
  answers: (Answer & { spaceId: string; day: string; clientId: string })[] = [];
  /** Demo mode: the pretend partner sends today's snapshot this long after pairing (ms). */
  demoSnapMs: number | null = null;
  /** Demo mode: makes the pretend partner's photo (the browser draws one). */
  demoPhoto: (() => Promise<Blob>) | null = null;
  snapshots: (Snapshot & { spaceId: string; clientId: string })[] = [];
  /** The "storage bucket": path → file. */
  files = new Map<string, Blob>();
  /** Demo mode: the pretend partner adds a scrapbook memory this long after pairing (ms). */
  demoScrapbookMs: number | null = null;
  entries: (Omit<ScrapbookEntry, 'photos'> & { spaceId: string; clientId: string | null })[] = [];
  photos: (ScrapbookPhoto & { spaceId: string })[] = [];
  scrapbookFiles = new Map<string, Blob>();
  bucket: (BucketItem & { spaceId: string })[] = [];
  pushSubs: (PushSubscriptionInput & { userId: string })[] = [];
  /** Sent-heart times per user, for the 30-per-10-minutes limit. */
  pingTimes = new Map<string, number[]>();
  #subs = new Set<{ spaceId: string; onChange: (t: string) => void }>();
  #n = 0;

  id(): string {
    this.#n += 1;
    return `00000000-0000-4000-8000-${String(this.#n).padStart(12, '0')}`;
  }

  addUser(email: string, password: string): FakeUser {
    const user = { id: this.id(), email, password };
    this.users.push(user);
    return user;
  }

  spaceOf(userId: string): FakeSpace | undefined {
    return this.spaces.find((s) => s.memberIds.includes(userId));
  }

  watch(spaceId: string, onChange: (t: string) => void): () => void {
    const sub = { spaceId, onChange };
    this.#subs.add(sub);
    return () => this.#subs.delete(sub);
  }

  changed(spaceId: string, table: string): void {
    for (const s of this.#subs) if (s.spaceId === spaceId) setTimeout(() => s.onChange(table), 0);
  }
}

const PROMPTS: Prompt[] = [
  { id: 1, text: 'What small thing made you smile this week?', category: 'fun' },
  {
    id: 2,
    text: 'If we could teleport anywhere for one evening, where would we go?',
    category: 'future',
  },
  { id: 3, text: 'What is a song that always reminds you of us?', category: 'nostalgic' },
  {
    id: 4,
    text: 'Would you rather live on a houseboat or in a treehouse?',
    category: 'would-you-rather',
  },
  { id: 5, text: 'What is something you are quietly proud of?', category: 'deep' },
];

/** 'YYYY-MM-DD' for `date` in a timezone. */
function dayIn(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** The instant of the next midnight in a timezone (good to the minute, which is enough here). */
function nextMidnight(now: Date, timeZone: string): string {
  const today = dayIn(now, timeZone);
  let t = now.getTime();
  // Step forward in 15-minute jumps, then back by minutes, until the day changes.
  while (dayIn(new Date(t), timeZone) === today) t += 15 * 60_000;
  while (dayIn(new Date(t - 60_000), timeZone) !== today) t -= 60_000;
  return new Date(t).toISOString();
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const AVATARS: Avatar[] = [
  { id: 'fish', label: 'Fish', defaultTheme: 'blush' },
  { id: 'turtle', label: 'Turtle', defaultTheme: 'amethyst' },
];

export class FakeDataSource implements DataSource {
  #session: Session | null = null;
  readonly #authListeners = new Set<(s: Session | null) => void>();

  constructor(readonly server: FakeServer = new FakeServer()) {}

  #setSession(s: Session | null) {
    this.#session = s;
    for (const l of this.#authListeners) setTimeout(() => l(s), 0);
  }

  #code(): string {
    let c = '';
    for (let i = 0; i < 8; i++) c += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    return c;
  }

  #space(): FakeSpace | undefined {
    return this.#session ? this.server.spaceOf(this.#session.userId) : undefined;
  }

  async getSession() {
    return this.#session;
  }

  onAuthChange(listener: (s: Session | null) => void) {
    this.#authListeners.add(listener);
    return () => this.#authListeners.delete(listener);
  }

  async signUp(email: string, password: string): Promise<Result<{ needsConfirmation: boolean }>> {
    if (password.length < 10) return err('validation', 'weak_password');
    if (this.server.users.some((u) => u.email === email)) return err('conflict', 'email_taken');
    this.server.addUser(email, password);
    return ok({ needsConfirmation: false });
  }

  async signIn(email: string, password: string): Promise<Result<Session>> {
    const u = this.server.users.find((x) => x.email === email && x.password === password);
    if (!u) return err('auth', 'invalid_credentials');
    const s = { userId: u.id, email: u.email };
    this.#setSession(s);
    return ok(s);
  }

  async signOut() {
    this.#setSession(null);
    return ok(undefined);
  }

  async requestPasswordReset() {
    return ok(undefined);
  }

  async verifyRecoveryLink() {
    return ok(undefined);
  }

  async updatePassword() {
    return ok(undefined);
  }

  async listAvatars() {
    return ok(AVATARS);
  }

  async listProfiles(): Promise<Result<Profile[]>> {
    if (!this.#session) return err('auth');
    const me = this.#session.userId;
    const space = this.#space();
    const visible = [...this.server.profiles.values()].filter(
      (p) => p.userId === me || (space?.memberIds.includes(p.userId) ?? false),
    );
    return ok(visible);
  }

  async saveProfile(input: ProfileInput): Promise<Result<Profile>> {
    if (!this.#session) return err('auth');
    const prev = this.server.profiles.get(this.#session.userId);
    const p: Profile = {
      ...input,
      userId: this.#session.userId,
      theme: input.theme ?? prev?.theme ?? DEFAULT_THEME,
      notifyPrefs: input.notifyPrefs ?? prev?.notifyPrefs ?? DEFAULT_NOTIFY,
      quietHours: input.quietHours ?? prev?.quietHours ?? DEFAULT_QUIET,
      birthday: prev?.birthday ?? null,
    };
    this.server.profiles.set(p.userId, p);
    const space = this.#space();
    if (space) this.server.changed(space.id, 'profiles');
    return ok(p);
  }

  async getSpace(): Promise<Result<Space | null>> {
    if (!this.#session) return err('auth');
    const s = this.#space();
    return ok(s ? { ...s, memberIds: [...s.memberIds] } : null);
  }

  async createSpace(timezone: string): Promise<Result<Invite & { spaceId: string }>> {
    if (!this.#session) return err('auth');
    if (this.#space()) return err('conflict', 'already_in_space');
    const space: FakeSpace = {
      id: this.server.id(),
      homeTimezone: timezone,
      status: 'active',
      inviteCode: this.#code(),
      inviteExpiresAt: new Date(Date.now() + 48 * 3600_000).toISOString(),
      memberIds: [this.#session.userId],
    };
    this.server.spaces.push(space);
    if (this.server.autoPartnerMs !== null) this.#scheduleDemoPartner(space);
    return ok({
      spaceId: space.id,
      inviteCode: space.inviteCode!,
      inviteExpiresAt: space.inviteExpiresAt!,
    });
  }

  #scheduleDemoPartner(space: FakeSpace) {
    setTimeout(() => {
      if (space.memberIds.length !== 1 || space.status !== 'active') return;
      const me = this.server.profiles.get(space.memberIds[0]!);
      const partner = this.server.addUser(`partner-${space.id}@demo.local`, 'demo-partner-pw');
      this.server.profiles.set(partner.id, {
        userId: partner.id,
        displayName: 'Demo partner',
        avatarId: me?.avatarId === 'turtle' ? 'fish' : 'turtle',
        timezone: 'America/New_York',
        cityLabel: null,
        lat: null,
        lon: null,
        sleepStart: '23:00',
        sleepEnd: '07:00',
        tempUnit: 'F',
        theme: DEFAULT_THEME,
      });
      space.memberIds.push(partner.id);
      space.inviteCode = space.inviteExpiresAt = null;
      const inDays = (d: number) =>
        new Date(Date.now() + d * 86_400_000 + 4 * 3_600_000).toISOString();
      const ideas: [string, BucketItem['category'], string?][] = [
        ['Next visit', 'next-visit', inDays(12)],
        ['Watch a movie in sync', 'video-date'],
        ['Cook the same recipe on call', 'video-date'],
        ['Find the best taco place', 'next-visit'],
        ['Build a lighthouse together', 'minecraft'],
        ['See the northern lights', 'someday'],
      ];
      ideas.forEach(([title, category, dueAt], i) =>
        this.server.bucket.push({
          id: this.server.id(),
          spaceId: space.id,
          createdBy: partner.id,
          title,
          note: '',
          category,
          done: false,
          doneAt: null,
          doneBy: null,
          scrapbookEntryId: null,
          dueAt: dueAt ?? null,
          sort: i,
          createdAt: new Date().toISOString(),
          clientId: null,
        }),
      );
      this.server.changed(space.id, 'space_members');
      this.#scheduleDemoHearts(space, partner.id);
      this.#scheduleDemoAnswer(space, partner.id);
      this.#scheduleDemoSnapshot(space, partner.id);
      this.#scheduleDemoMemory(space, partner.id);
    }, this.server.autoPartnerMs ?? 0);
  }

  #scheduleDemoAnswer(space: FakeSpace, partnerId: string) {
    const after = this.server.demoAnswerMs;
    if (after === null) return;
    setTimeout(() => {
      if (space.status !== 'active') return;
      const day = this.#todayFor(space);
      if (
        this.server.answers.some(
          (a) => a.spaceId === space.id && a.day === day && a.createdBy === partnerId,
        )
      )
        return;
      this.server.answers.push({
        id: this.server.id(),
        spaceId: space.id,
        day,
        createdBy: partnerId,
        body: 'Honestly? Hearing your voice on our call last night. That and the good coffee.',
        createdAt: new Date().toISOString(),
        clientId: this.server.id(),
      });
      this.server.changed(space.id, 'prompt_answers');
    }, after);
  }

  #scheduleDemoSnapshot(space: FakeSpace, partnerId: string) {
    const after = this.server.demoSnapMs;
    const make = this.server.demoPhoto;
    if (after === null || !make) return;
    setTimeout(() => {
      void make().then((blob) => {
        if (space.status !== 'active') return;
        const day = this.#todayFor(space);
        if (
          this.server.snapshots.some(
            (s) => s.spaceId === space.id && s.day === day && s.createdBy === partnerId,
          )
        )
          return;
        const base = `${space.id}/${day}/${partnerId}`;
        this.server.files.set(`${base}.jpg`, blob);
        this.server.files.set(`${base}_thumb.jpg`, blob);
        this.server.snapshots.push({
          id: this.server.id(),
          spaceId: space.id,
          day,
          createdBy: partnerId,
          storagePath: `${base}.jpg`,
          thumbPath: `${base}_thumb.jpg`,
          width: 1536,
          height: 2048,
          createdAt: new Date().toISOString(),
          clientId: this.server.id(),
        });
        this.server.changed(space.id, 'snapshots');
      });
    }, after);
  }

  #scheduleDemoMemory(space: FakeSpace, partnerId: string) {
    const after = this.server.demoScrapbookMs;
    const make = this.server.demoPhoto;
    if (after === null || !make) return;
    setTimeout(() => {
      void make().then((blob) => {
        if (space.status !== 'active') return;
        const entryId = this.server.id();
        const photoId = this.server.id();
        this.server.entries.push({
          id: entryId,
          spaceId: space.id,
          createdBy: partnerId,
          happenedOn: new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10),
          title: 'Sunset walk',
          note: 'The sky did that pink thing again. Next time you are here we are going.',
          tags: ['visit', 'date-night'],
          createdAt: new Date().toISOString(),
          clientId: null,
        });
        const base = `${space.id}/${entryId}/${photoId}`;
        this.server.scrapbookFiles.set(`${base}.jpg`, blob);
        this.server.scrapbookFiles.set(`${base}_thumb.jpg`, blob);
        this.server.photos.push({
          id: photoId,
          entryId,
          spaceId: space.id,
          createdBy: partnerId,
          storagePath: `${base}.jpg`,
          thumbPath: `${base}_thumb.jpg`,
          width: 1152,
          height: 1536,
          sort: 0,
        });
        this.server.changed(space.id, 'scrapbook_entries');
      });
    }, after);
  }

  /** Whether you may see a snapshot: your own, or any from a day you've snapped too. */
  #canSeeSnapshot(s: { spaceId: string; day: string; createdBy: string }, me: string): boolean {
    return (
      s.createdBy === me ||
      this.server.snapshots.some(
        (x) => x.spaceId === s.spaceId && x.day === s.day && x.createdBy === me,
      )
    );
  }

  /** The day in the space's home timezone, with today's question picked. */
  #todayFor(space: FakeSpace): string {
    const day = dayIn(new Date(), space.homeTimezone);
    if (!this.server.dailyPrompts.some((d) => d.spaceId === space.id && d.day === day)) {
      const used = this.server.dailyPrompts.filter((d) => d.spaceId === space.id).length;
      const prompt = PROMPTS[used % PROMPTS.length]!;
      this.server.dailyPrompts.push({ spaceId: space.id, day, promptId: prompt.id });
    }
    return day;
  }

  #scheduleDemoHearts(space: FakeSpace, partnerId: string) {
    const every = this.server.demoHeartMs;
    if (every === null) return;
    const timer = setInterval(() => {
      if (space.status !== 'active' || !space.memberIds.includes(partnerId)) {
        clearInterval(timer);
        return;
      }
      this.server.pings.push({
        id: this.server.id(),
        spaceId: space.id,
        createdBy: partnerId,
        createdAt: new Date().toISOString(),
        clientId: null,
      });
      this.server.changed(space.id, 'pings');
    }, every);
  }

  async joinSpace(code: string): Promise<Result<string>> {
    if (!this.#session) return err('auth');
    if (this.#space()) return err('conflict', 'already_in_space');
    const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const space = this.server.spaces.find(
      (s) =>
        s.inviteCode === normalized &&
        s.status === 'active' &&
        s.memberIds.length < 2 &&
        s.inviteExpiresAt !== null &&
        new Date(s.inviteExpiresAt) > new Date(),
    );
    if (!space) return err('validation', 'invalid_code');
    space.memberIds.push(this.#session.userId);
    space.inviteCode = space.inviteExpiresAt = null;
    this.server.changed(space.id, 'space_members');
    return ok(space.id);
  }

  async rotateInvite(): Promise<Result<Invite>> {
    const space = this.#space();
    if (!space) return err('forbidden', 'no_space');
    if (space.memberIds.length !== 1 || space.status !== 'active')
      return err('conflict', 'space_full');
    space.inviteCode = this.#code();
    space.inviteExpiresAt = new Date(Date.now() + 48 * 3600_000).toISOString();
    return ok({ inviteCode: space.inviteCode, inviteExpiresAt: space.inviteExpiresAt });
  }

  async leaveSpace(): Promise<Result<void>> {
    const space = this.#space();
    if (!space || !this.#session) return err('forbidden', 'no_space');
    const me = this.#session.userId;
    space.memberIds = space.memberIds.filter((id) => id !== me);
    this.server.pokes = this.server.pokes.filter((p) => p.createdBy !== me);
    space.status = 'dissolved';
    space.inviteCode = space.inviteExpiresAt = null;
    this.server.changed(space.id, 'space_members');
    return ok(undefined);
  }

  async deleteAccount(): Promise<Result<void>> {
    if (!this.#session) return err('auth');
    const me = this.#session.userId;
    const space = this.#space();
    if (space) await this.leaveSpace();
    this.server.profiles.delete(me);
    this.server.users = this.server.users.filter((u) => u.id !== me);
    this.#setSession(null);
    return ok(undefined);
  }

  async getToday(): Promise<Result<Today>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    if (!space) return err('forbidden', 'no_space');
    const me = this.#session.userId;
    const day =
      space.status === 'active' ? this.#todayFor(space) : dayIn(new Date(), space.homeTimezone);
    const dp = this.server.dailyPrompts.find((d) => d.spaceId === space.id && d.day === day);
    const todays = this.server.answers.filter((a) => a.spaceId === space.id && a.day === day);
    const strip = ({ id, createdBy, body, createdAt }: Answer): Answer => ({
      id,
      createdBy,
      body,
      createdAt,
    });
    const mine = todays.find((a) => a.createdBy === me);
    const theirs = todays.find((a) => a.createdBy !== me);
    const snaps = this.server.snapshots.filter((s) => s.spaceId === space.id && s.day === day);
    const mySnap = snaps.find((s) => s.createdBy === me);
    const theirSnap = snaps.find((s) => s.createdBy !== me);
    const plain = ({ spaceId, clientId, ...s }: (typeof snaps)[number]): Snapshot => (
      void spaceId,
      void clientId,
      s
    );
    return ok({
      mySnapshot: mySnap ? plain(mySnap) : null,
      partnerSnapshot: mySnap && theirSnap ? plain(theirSnap) : null,
      partnerSnapped: theirSnap !== undefined,
      day,
      prompt: PROMPTS.find((p) => p.id === dp?.promptId) ?? null,
      myAnswer: mine ? strip(mine) : null,
      partnerAnswer: mine && theirs ? strip(theirs) : null,
      partnerAnswered: theirs !== undefined,
      rolloverAt: nextMidnight(new Date(), space.homeTimezone),
    });
  }

  async submitAnswer(
    spaceId: string,
    body: string,
    clientId: string,
    day?: string,
  ): Promise<Result<Answer>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    if (!space || space.id !== spaceId || space.status !== 'active')
      return err('forbidden', 'no_space');
    const text = body.trim();
    if (text.length < 1 || text.length > 1000) return err('validation');
    const me = this.#session.userId;
    const today = this.#todayFor(space);
    const retry = this.server.answers.find((a) => a.spaceId === spaceId && a.clientId === clientId);
    if (retry) {
      const { id, createdBy, body: b, createdAt } = retry;
      return ok({ id, createdBy, body: b, createdAt });
    }
    if (day && day !== today) return err('validation', 'stale_day');
    if (
      this.server.answers.some(
        (a) => a.spaceId === spaceId && a.day === today && a.createdBy === me,
      )
    )
      return err('conflict', 'already_answered');
    const day_ = today;
    const answer = {
      id: this.server.id(),
      createdBy: me,
      body: text,
      createdAt: new Date().toISOString(),
    };
    this.server.answers.push({ ...answer, spaceId, day: day_, clientId });
    this.server.changed(spaceId, 'prompt_answers');
    return ok(answer);
  }

  async listHistory(): Promise<Result<HistoryDay[]>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    if (!space) return ok([]);
    const me = this.#session.userId;
    const days = this.server.dailyPrompts
      .filter((d) => d.spaceId === space.id)
      .sort((a, b) => b.day.localeCompare(a.day));
    return ok(
      days.flatMap((d): HistoryDay[] => {
        const prompt = PROMPTS.find((p) => p.id === d.promptId);
        if (!prompt) return [];
        const all = this.server.answers.filter((a) => a.spaceId === space.id && a.day === d.day);
        const answered = all.some((a) => a.createdBy === me);
        const answers = all
          .filter((a) => a.createdBy === me || answered)
          .map(({ id, createdBy, body, createdAt }) => ({ id, createdBy, body, createdAt }));
        return [{ day: d.day, prompt, answers }];
      }),
    );
  }

  async uploadSnapshot(
    spaceId: string,
    day: string,
    photo: PhotoUpload,
    clientId: string,
  ): Promise<Result<Snapshot>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    if (!space || space.id !== spaceId || space.status !== 'active')
      return err('forbidden', 'no_space');
    const me = this.#session.userId;
    const today = this.#todayFor(space);
    // Storage only accepts today's folder.
    if (day !== today) return err('forbidden');
    if (photo.full.size > 10 * 1024 * 1024) return err('validation', 'photo_too_big');
    const existing = this.server.snapshots.find(
      (s) =>
        s.spaceId === spaceId && (s.clientId === clientId || (s.day === day && s.createdBy === me)),
    );
    if (existing) {
      const { spaceId: _s, clientId: _c, ...snap } = existing;
      void _s;
      void _c;
      return ok(snap);
    }
    const base = `${spaceId}/${day}/${me}`;
    this.server.files.set(`${base}.jpg`, photo.full);
    this.server.files.set(`${base}_thumb.jpg`, photo.thumb);
    const snap: Snapshot = {
      id: this.server.id(),
      day,
      createdBy: me,
      storagePath: `${base}.jpg`,
      thumbPath: `${base}_thumb.jpg`,
      width: photo.width,
      height: photo.height,
      createdAt: new Date().toISOString(),
    };
    this.server.snapshots.push({ ...snap, spaceId, clientId });
    this.server.changed(spaceId, 'snapshots');
    return ok(snap);
  }

  async listSnapshots(): Promise<Result<Snapshot[]>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    if (!space) return ok([]);
    const me = this.#session.userId;
    return ok(
      this.server.snapshots
        .filter((s) => s.spaceId === space.id && this.#canSeeSnapshot(s, me))
        .sort((a, b) => b.day.localeCompare(a.day))
        .map(({ spaceId, clientId, ...s }) => (void spaceId, void clientId, s)),
    );
  }

  /** Signed links become object URLs for the in-memory files. */
  readonly #urls = new Map<string, string>();

  async signPhotoUrls(
    bucket: PhotoBucket,
    paths: readonly string[],
  ): Promise<Result<Record<string, string>>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    const me = this.#session.userId;
    const out: Record<string, string> = {};
    if (bucket === 'scrapbook') {
      for (const path of paths) {
        if (!space || path.split('/')[0] !== space.id) continue;
        const blob = this.server.scrapbookFiles.get(path);
        if (!blob) continue;
        let url = this.#urls.get(`scrapbook:${path}`);
        if (!url) {
          url = URL.createObjectURL(blob);
          this.#urls.set(`scrapbook:${path}`, url);
        }
        out[path] = url;
      }
      return ok(out);
    }
    for (const path of paths) {
      const [sid, day, file] = path.split('/');
      const owner = file?.replace(/(_thumb)?\.jpg$/, '') ?? '';
      if (!space || sid !== space.id || !day) continue;
      if (!this.#canSeeSnapshot({ spaceId: sid, day, createdBy: owner }, me)) continue;
      const blob = this.server.files.get(path);
      if (!blob) continue;
      let url = this.#urls.get(path);
      if (!url) {
        url = URL.createObjectURL(blob);
        this.#urls.set(path, url);
      }
      out[path] = url;
    }
    return ok(out);
  }

  #entryOut(e: (typeof this.server.entries)[number]): ScrapbookEntry {
    const { spaceId, clientId, ...rest } = e;
    void spaceId;
    void clientId;
    return {
      ...rest,
      photos: this.server.photos
        .filter((p) => p.entryId === e.id)
        .sort((a, b) => a.sort - b.sort)
        .map(({ spaceId: s, ...p }) => (void s, p)),
    };
  }

  async listScrapbook(): Promise<Result<ScrapbookEntry[]>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    if (!space) return ok([]);
    return ok(
      this.server.entries
        .filter((e) => e.spaceId === space.id)
        .sort(
          (a, b) =>
            b.happenedOn.localeCompare(a.happenedOn) || b.createdAt.localeCompare(a.createdAt),
        )
        .map((e) => this.#entryOut(e)),
    );
  }

  async saveEntry(
    spaceId: string,
    input: EntryInput,
    opts: { id?: string; clientId?: string },
  ): Promise<Result<ScrapbookEntry>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    if (!space || space.id !== spaceId || space.status !== 'active')
      return err('forbidden', 'no_space');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.happenedOn)) return err('validation');
    if (input.title.length > 120 || input.note.length > 5000) return err('validation');
    if (input.tags.length > MAX_TAGS || input.tags.some((t) => !/^[a-z0-9-]{1,24}$/.test(t)))
      return err('validation');
    const values = {
      happenedOn: input.happenedOn,
      title: input.title.trim(),
      note: input.note.trim(),
      tags: [...input.tags],
    };
    if (opts.id) {
      const e = this.server.entries.find((x) => x.id === opts.id && x.spaceId === spaceId);
      if (!e) return err('forbidden');
      Object.assign(e, values);
      this.server.changed(spaceId, 'scrapbook_entries');
      return ok(this.#entryOut(e));
    }
    const dup = opts.clientId
      ? this.server.entries.find((x) => x.spaceId === spaceId && x.clientId === opts.clientId)
      : undefined;
    if (dup) return ok(this.#entryOut(dup));
    const e = {
      id: this.server.id(),
      spaceId,
      createdBy: this.#session.userId,
      createdAt: new Date().toISOString(),
      clientId: opts.clientId ?? null,
      ...values,
    };
    this.server.entries.push(e);
    this.server.changed(spaceId, 'scrapbook_entries');
    return ok(this.#entryOut(e));
  }

  async deleteEntry(entry: ScrapbookEntry): Promise<Result<void>> {
    const space = this.#space();
    if (!space || space.status !== 'active') return err('forbidden', 'no_space');
    const gone = this.server.photos.filter((p) => p.entryId === entry.id);
    for (const p of gone) {
      this.server.scrapbookFiles.delete(p.storagePath);
      this.server.scrapbookFiles.delete(p.thumbPath);
    }
    this.server.photos = this.server.photos.filter((p) => p.entryId !== entry.id);
    this.server.entries = this.server.entries.filter(
      (e) => !(e.id === entry.id && e.spaceId === space.id),
    );
    // Like the foreign key: a bucket item linked to it just loses the link.
    this.server.bucket = this.server.bucket.map((b) =>
      b.scrapbookEntryId === entry.id ? { ...b, scrapbookEntryId: null } : b,
    );
    this.server.changed(space.id, 'scrapbook_entries');
    return ok(undefined);
  }

  async addEntryPhoto(
    spaceId: string,
    entryId: string,
    photoId: string,
    photo: PhotoUpload,
    sort: number,
  ): Promise<Result<ScrapbookPhoto>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    if (!space || space.id !== spaceId || space.status !== 'active')
      return err('forbidden', 'no_space');
    if (!this.server.entries.some((e) => e.id === entryId && e.spaceId === spaceId))
      return err('forbidden');
    const existing = this.server.photos.find((p) => p.id === photoId);
    if (existing) {
      const { spaceId: s, ...p } = existing;
      void s;
      return ok(p);
    }
    if (this.server.photos.filter((p) => p.entryId === entryId).length >= MAX_ENTRY_PHOTOS)
      return err('validation');
    const base = `${spaceId}/${entryId}/${photoId}`;
    this.server.scrapbookFiles.set(`${base}.jpg`, photo.full);
    this.server.scrapbookFiles.set(`${base}_thumb.jpg`, photo.thumb);
    const p: ScrapbookPhoto = {
      id: photoId,
      entryId,
      createdBy: this.#session.userId,
      storagePath: `${base}.jpg`,
      thumbPath: `${base}_thumb.jpg`,
      width: photo.width,
      height: photo.height,
      sort,
    };
    this.server.photos.push({ ...p, spaceId });
    this.server.changed(spaceId, 'scrapbook_photos');
    return ok(p);
  }

  async deleteEntryPhoto(photo: ScrapbookPhoto): Promise<Result<void>> {
    const space = this.#space();
    if (!space || space.status !== 'active') return err('forbidden', 'no_space');
    this.server.photos = this.server.photos.filter((p) => p.id !== photo.id);
    this.server.scrapbookFiles.delete(photo.storagePath);
    this.server.scrapbookFiles.delete(photo.thumbPath);
    this.server.changed(space.id, 'scrapbook_photos');
    return ok(undefined);
  }

  async setHomeTimezone(tz: string): Promise<Result<void>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    if (!space || space.status !== 'active') return err('forbidden', 'no_space');
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
    } catch {
      return err('validation', 'invalid_timezone');
    }
    space.homeTimezone = tz;
    this.server.changed(space.id, 'spaces');
    return ok(undefined);
  }

  async listPings(since: string): Promise<Result<Ping[]>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    if (!space) return ok([]);
    return ok(
      this.server.pings
        .filter((p) => p.spaceId === space.id && p.createdAt >= since)
        .map(({ id, createdBy, createdAt }) => ({ id, createdBy, createdAt })),
    );
  }

  async sendPing(spaceId: string, clientId: string): Promise<Result<Ping>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    if (!space || space.id !== spaceId || space.status !== 'active')
      return err('forbidden', 'no_space');
    const dup = this.server.pings.find((p) => p.spaceId === spaceId && p.clientId === clientId);
    if (dup) return ok({ id: dup.id, createdBy: dup.createdBy, createdAt: dup.createdAt });
    const me = this.#session.userId;
    const now = Date.now();
    const recent = (this.server.pingTimes.get(me) ?? []).filter((t) => t > now - 600_000);
    if (recent.length >= 30) return err('rate_limited');
    this.server.pingTimes.set(me, [...recent, now]);
    const ping = { id: this.server.id(), createdBy: me, createdAt: new Date(now).toISOString() };
    this.server.pings.push({ ...ping, spaceId, clientId });
    this.server.changed(spaceId, 'pings');
    return ok(ping);
  }

  async listPokes(since: string): Promise<Result<Poke[]>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    if (!space) return ok([]);
    return ok(
      this.server.pokes
        .filter((p) => p.spaceId === space.id && (!p.seen || p.createdAt >= since))
        .map(({ id, kind, createdBy, createdAt, seen }) => ({
          id,
          kind,
          createdBy,
          createdAt,
          seen,
        })),
    );
  }

  async sendPoke(spaceId: string, kind: PokeKind, clientId: string): Promise<Result<void>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    if (!space || space.id !== spaceId || space.status !== 'active')
      return err('forbidden', 'no_space');
    if (this.server.pokes.some((p) => p.clientId === clientId)) return ok(undefined);
    const me = this.#session.userId;
    const since = Date.now() - 600_000;
    const recent = this.server.pokes.filter(
      (p) => p.createdBy === me && Date.parse(p.createdAt) > since,
    );
    if (recent.length >= 60) return err('rate_limited');
    const add = (createdBy: string, id: string) => {
      this.server.pokes.push({
        id: this.server.id(),
        kind,
        createdAt: new Date().toISOString(),
        spaceId,
        createdBy,
        clientId: id,
        seen: false,
      });
      this.server.changed(spaceId, 'pokes');
    };
    add(me, clientId);
    const partner = space.memberIds.find((id) => id !== me);
    if (this.server.demoPokeBackMs !== null && partner) {
      if (this.server.demoPokeTimer) clearTimeout(this.server.demoPokeTimer);
      this.server.demoPokeTimer = setTimeout(() => {
        if (space.status === 'active') add(partner, this.server.id());
      }, this.server.demoPokeBackMs);
    }
    return ok(undefined);
  }

  async markPokesSeen(ids: readonly string[]): Promise<Result<void>> {
    if (!this.#session) return err('auth');
    const me = this.#session.userId;
    const space = this.#space();
    for (const p of this.server.pokes)
      if (p.spaceId === space?.id && p.createdBy !== me && ids.includes(p.id)) p.seen = true;
    if (space) this.server.changed(space.id, 'pokes');
    return ok(undefined);
  }

  async listBucket(): Promise<Result<BucketItem[]>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    if (!space) return ok([]);
    return ok(
      this.server.bucket
        .filter((b) => b.spaceId === space.id)
        .map(({ spaceId, ...b }) => (void spaceId, b))
        .sort(
          (a, b) =>
            a.category.localeCompare(b.category) ||
            a.sort - b.sort ||
            a.createdAt.localeCompare(b.createdAt),
        ),
    );
  }

  #bucketValid(p: BucketPatch): boolean {
    if (p.title !== undefined) {
      const t = p.title.trim();
      if (t.length < 1 || t.length > MAX_BUCKET_TITLE) return false;
    }
    if (p.note !== undefined && p.note.length > 2000) return false;
    if (p.dueAt && Number.isNaN(Date.parse(p.dueAt))) return false;
    if (p.sort !== undefined && !Number.isFinite(p.sort)) return false;
    return true;
  }

  async addBucketItem(
    spaceId: string,
    input: BucketInput & { sort: number },
    clientId: string,
  ): Promise<Result<BucketItem>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    if (!space || space.id !== spaceId || space.status !== 'active')
      return err('forbidden', 'no_space');
    if (!this.#bucketValid(input)) return err('validation');
    const dup = this.server.bucket.find((b) => b.spaceId === spaceId && b.clientId === clientId);
    if (dup) return ok(this.#bucketOut(dup));
    const item = {
      id: this.server.id(),
      spaceId,
      createdBy: this.#session.userId,
      title: input.title.trim(),
      note: input.note.trim(),
      category: 'someday' as const,
      done: false,
      doneAt: null,
      doneBy: null,
      scrapbookEntryId: null,
      dueAt: input.dueAt ? new Date(input.dueAt).toISOString() : null,
      sort: input.sort,
      createdAt: new Date().toISOString(),
      clientId,
    };
    this.server.bucket.push(item);
    this.server.changed(spaceId, 'bucket_items');
    return ok(this.#bucketOut(item));
  }

  async updateBucketItem(id: string, patch: BucketPatch): Promise<Result<BucketItem>> {
    if (!this.#session) return err('auth');
    const space = this.#space();
    if (!space || space.status !== 'active') return err('forbidden', 'no_space');
    const i = this.server.bucket.findIndex((b) => b.id === id && b.spaceId === space.id);
    const old = this.server.bucket[i];
    if (!old) return err('forbidden');
    if (!this.#bucketValid(patch)) return err('validation');
    if (
      patch.scrapbookEntryId &&
      !this.server.entries.some((e) => e.id === patch.scrapbookEntryId && e.spaceId === space.id)
    )
      return err('validation');
    const next = {
      ...old,
      ...(patch.title !== undefined && { title: patch.title.trim() }),
      ...(patch.note !== undefined && { note: patch.note.trim() }),
      ...(patch.dueAt !== undefined && {
        dueAt: patch.dueAt ? new Date(patch.dueAt).toISOString() : null,
      }),
      ...(patch.sort !== undefined && { sort: patch.sort }),
      ...(patch.scrapbookEntryId !== undefined && { scrapbookEntryId: patch.scrapbookEntryId }),
    };
    // Same rules as the server trigger: it stamps who checked it off and when.
    if (patch.done === true && !old.done) {
      next.done = true;
      next.doneAt = new Date().toISOString();
      next.doneBy = this.#session.userId;
    } else if (patch.done === false) {
      next.done = false;
      next.doneAt = null;
      next.doneBy = null;
    }
    this.server.bucket[i] = next;
    this.server.changed(space.id, 'bucket_items');
    return ok(this.#bucketOut(next));
  }

  async deleteBucketItem(id: string): Promise<Result<void>> {
    const space = this.#space();
    if (!space || space.status !== 'active') return err('forbidden', 'no_space');
    this.server.bucket = this.server.bucket.filter((b) => !(b.id === id && b.spaceId === space.id));
    this.server.changed(space.id, 'bucket_items');
    return ok(undefined);
  }

  async savePushSubscription(sub: PushSubscriptionInput): Promise<Result<void>> {
    if (!this.#session) return err('auth');
    if (!sub.endpoint.startsWith('https://')) return err('validation');
    const other = this.server.pushSubs.find((s) => s.endpoint === sub.endpoint);
    // Like row-level security: another person's subscription can't be taken over.
    if (other && other.userId !== this.#session.userId) return err('forbidden');
    this.server.pushSubs = [
      ...this.server.pushSubs.filter((s) => s.endpoint !== sub.endpoint),
      { ...sub, userId: this.#session.userId },
    ];
    return ok(undefined);
  }

  async deletePushSubscription(endpoint: string): Promise<Result<void>> {
    if (!this.#session) return err('auth');
    const me = this.#session.userId;
    this.server.pushSubs = this.server.pushSubs.filter(
      (s) => !(s.endpoint === endpoint && s.userId === me),
    );
    return ok(undefined);
  }

  #bucketOut({ spaceId, ...b }: BucketItem & { spaceId: string }): BucketItem {
    void spaceId;
    return b;
  }

  subscribe(spaceId: string, onChange: (t: string) => void, onStatus: (s: RealtimeStatus) => void) {
    const unsub = this.server.watch(spaceId, onChange);
    setTimeout(() => onStatus('connected'), 0);
    return unsub;
  }
}
