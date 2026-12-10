// In-memory DataSource for unit tests and for running the UI without a backend
// (`VITE_FAKE_BACKEND=1`). It mimics the server's rules closely enough for UI work; the real
// rules live in Postgres and are tested with pgTAP.

import { err, ok, type Result } from '../errors/index.ts';
import { DEFAULT_THEME } from '../profile/theme.ts';
import type {
  Avatar,
  DataSource,
  Invite,
  Profile,
  ProfileInput,
  RealtimeStatus,
  Session,
  Space,
} from './types.ts';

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
  spaces: FakeSpace[] = [];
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
      this.server.changed(space.id, 'space_members');
    }, this.server.autoPartnerMs ?? 0);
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

  subscribe(spaceId: string, onChange: (t: string) => void, onStatus: (s: RealtimeStatus) => void) {
    const unsub = this.server.watch(spaceId, onChange);
    setTimeout(() => onStatus('connected'), 0);
    return unsub;
  }
}
