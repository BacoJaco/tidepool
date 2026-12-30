// The only way features talk to the backend. Swapping or self-hosting the backend means writing
// another implementation of this interface; nothing in feature code changes.

import type { Result } from '../errors/index.ts';
import type { NotifyPrefs, QuietHours } from '../profile/prefs.ts';
import type { ProfileTheme } from '../profile/theme.ts';

export type { NotifyPrefs, QuietHours } from '../profile/prefs.ts';
export type { ProfileTheme } from '../profile/theme.ts';

export interface Session {
  readonly userId: string;
  readonly email: string;
}

export interface Avatar {
  readonly id: string;
  readonly label: string;
  readonly defaultTheme: string;
}

export type TempUnit = 'F' | 'C';

export interface Profile {
  readonly userId: string;
  readonly displayName: string;
  readonly avatarId: string | null;
  readonly timezone: string;
  readonly cityLabel: string | null;
  readonly lat: number | null;
  readonly lon: number | null;
  /** 'HH:MM' local time, or null when not set. */
  readonly sleepStart: string | null;
  readonly sleepEnd: string | null;
  readonly tempUnit: TempUnit;
  /** Cosmetic choices. Optional because profiles cached before this field existed lack it. */
  readonly theme?: ProfileTheme;
  /** Notification choices (§11). Optional for the same reason as `theme`. */
  readonly notifyPrefs?: NotifyPrefs;
  readonly quietHours?: QuietHours;
  /** 'MM-DD', or null when not set. Saving a profile leaves it as it is. */
  readonly birthday?: string | null;
}

/** Leaving `theme`, `notifyPrefs` or `quietHours` out keeps the stored value as it is. */
export type ProfileInput = Omit<Profile, 'userId'>;

export interface Space {
  readonly id: string;
  readonly homeTimezone: string;
  readonly status: 'active' | 'dissolved';
  readonly inviteCode: string | null;
  readonly inviteExpiresAt: string | null;
  readonly memberIds: readonly string[];
}

export interface Invite {
  readonly inviteCode: string;
  readonly inviteExpiresAt: string;
}

export type RealtimeStatus = 'connected' | 'disconnected';

/** A daily question from the shared bank. */
export interface Prompt {
  readonly id: number;
  readonly text: string;
  readonly category: string;
}

export interface Answer {
  readonly id: string;
  readonly createdBy: string;
  readonly body: string;
  readonly createdAt: string;
}

/** One person's photo for one day. Paths point into the private `snapshots` bucket. */
export interface Snapshot {
  readonly id: string;
  readonly day: string;
  readonly createdBy: string;
  readonly storagePath: string;
  readonly thumbPath: string;
  readonly width: number;
  readonly height: number;
  readonly createdAt: string;
}

export type PhotoBucket = 'snapshots' | 'scrapbook';

export interface ScrapbookPhoto {
  readonly id: string;
  readonly entryId: string;
  readonly createdBy: string;
  readonly storagePath: string;
  readonly thumbPath: string;
  readonly width: number;
  readonly height: number;
  readonly sort: number;
}

/** A memory: a day, a title, a note, tags and up to 20 photos. */
export interface ScrapbookEntry {
  readonly id: string;
  readonly createdBy: string;
  /** 'YYYY-MM-DD' */
  readonly happenedOn: string;
  readonly title: string;
  readonly note: string;
  readonly tags: readonly string[];
  readonly createdAt: string;
  /** In display order; the first is the cover. */
  readonly photos: readonly ScrapbookPhoto[];
}

export interface EntryInput {
  readonly happenedOn: string;
  readonly title: string;
  readonly note: string;
  readonly tags: readonly string[];
}

export const MAX_ENTRY_PHOTOS = 20;
export const MAX_TAGS = 8;
export const SUGGESTED_TAGS = [
  'instagram',
  'minecraft',
  'date-night',
  'visit',
  'call',
  'funny',
  'milestone',
] as const;

/** Lowercase, letters/digits/dashes, up to 24 characters; null when nothing usable is left. */
export function cleanTag(raw: string): string | null {
  const t = raw
    .trim()
    .toLowerCase()
    .replace(/^#/, '')
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  return t ? t : null;
}

/** A photo ready to upload (already resized and stripped of metadata). */
export interface PhotoUpload {
  readonly full: Blob;
  readonly thumb: Blob;
  readonly width: number;
  readonly height: number;
}

/** Today's question, as the server sees it (the day follows the space's home timezone). */
export interface Today {
  /** 'YYYY-MM-DD' in the space's home timezone. */
  readonly day: string;
  /** Null only when the space is dissolved and no question was picked today. */
  readonly prompt: Prompt | null;
  readonly myAnswer: Answer | null;
  /** Only present once you've answered (the blind reveal). */
  readonly partnerAnswer: Answer | null;
  /** Whether (not what) your partner answered. */
  readonly partnerAnswered: boolean;
  /** When the next question arrives (ISO time). */
  readonly rolloverAt: string;
  readonly mySnapshot: Snapshot | null;
  /** Only present once you've sent yours too. */
  readonly partnerSnapshot: Snapshot | null;
  readonly partnerSnapped: boolean;
}

/** One past day: its question and every answer you're allowed to see. */
export interface HistoryDay {
  readonly day: string;
  readonly prompt: Prompt;
  readonly answers: readonly Answer[];
}

/** A "thinking of you" heart. */
export interface Ping {
  readonly id: string;
  readonly createdBy: string;
  readonly createdAt: string;
}

export type PokeKind = 'hit' | 'kiss';

/** A hit or a kiss. */
export interface Poke {
  readonly id: string;
  readonly kind: PokeKind;
  readonly createdBy: string;
  readonly createdAt: string;
  /** It has played for the other person. */
  readonly seen: boolean;
}

/**
 * A label from when the bucket list was four lists. It isn't shown any more; it's kept so nothing
 * is lost, and it still picks the starting tags of a memory.
 */
export type BucketCategory = 'video-date' | 'next-visit' | 'minecraft' | 'someday';
export const BUCKET_CATEGORIES: readonly BucketCategory[] = [
  'video-date',
  'next-visit',
  'minecraft',
  'someday',
];

/** Something to do together. Either of you may edit, reorder, check off or delete it. */
export interface BucketItem {
  readonly id: string;
  readonly createdBy: string;
  readonly title: string;
  readonly note: string;
  readonly category: BucketCategory;
  readonly done: boolean;
  readonly doneAt: string | null;
  readonly doneBy: string | null;
  /** The scrapbook memory made when it was checked off. */
  readonly scrapbookEntryId: string | null;
  /** When it's planned for. Without a date it's an idea for someday. */
  readonly dueAt: string | null;
  /** Order among the undated ideas, smallest first. Fractional so a move touches one row. */
  readonly sort: number;
  readonly createdAt: string;
  /** The id the creating device chose, so an item added offline can be matched up. */
  readonly clientId: string | null;
}

export interface BucketInput {
  readonly title: string;
  readonly note: string;
  readonly dueAt: string | null;
}

export type BucketPatch = Partial<
  BucketInput & { sort: number; done: boolean; scrapbookEntryId: string | null }
>;

export const MAX_BUCKET_TITLE = 120;

/** A bucket-list item added offline. `id` is its outbox id, which becomes its client id. */
export interface PendingBucketItem {
  readonly id: string;
  readonly title: string;
  readonly dueAt: string | null;
}

/** A phone's Web Push subscription (from PushSubscription.toJSON()). */
export interface PushSubscriptionInput {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
  readonly userAgent: string;
}

export interface DataSource {
  // Auth
  getSession(): Promise<Session | null>;
  onAuthChange(listener: (session: Session | null) => void): () => void;
  /** `needsConfirmation` is true when the user must click the email link before signing in. */
  signUp(email: string, password: string): Promise<Result<{ needsConfirmation: boolean }>>;
  signIn(email: string, password: string): Promise<Result<Session>>;
  /** 'local' signs out this device; 'global' revokes every session of this user. */
  signOut(scope: 'local' | 'global'): Promise<Result<void>>;
  requestPasswordReset(email: string): Promise<Result<void>>;
  /** Sign in from a password-reset email link (`?token_hash=…&type=recovery`). */
  verifyRecoveryLink(tokenHash: string): Promise<Result<void>>;
  updatePassword(password: string): Promise<Result<void>>;

  // Catalog
  listAvatars(): Promise<Result<Avatar[]>>;

  // Profiles (your own, plus your partner's when paired)
  listProfiles(): Promise<Result<Profile[]>>;
  saveProfile(input: ProfileInput): Promise<Result<Profile>>;

  // Space
  getSpace(): Promise<Result<Space | null>>;
  createSpace(timezone: string): Promise<Result<Invite & { spaceId: string }>>;
  /** Fails with reason 'invalid_code' for a wrong, expired or already-used code. */
  joinSpace(code: string): Promise<Result<string>>;
  rotateInvite(): Promise<Result<Invite>>;
  leaveSpace(keepShared: boolean): Promise<Result<void>>;
  deleteAccount(): Promise<Result<void>>;

  // Daily question. The server picks the question, stamps the day and enforces the reveal.
  /** Today's question for your space (picks one if nobody has asked yet today). */
  getToday(): Promise<Result<Today>>;
  /** `clientId` makes a retried send land once; answering twice counts as success. */
  /**
   * Answer today's question. `day` is the day the question was shown (answers queued offline
   * pass it): if that day has ended, the answer is refused with `stale_day` instead of landing on
   * a newer question.
   */
  submitAnswer(
    spaceId: string,
    body: string,
    clientId: string,
    day?: string,
  ): Promise<Result<Answer>>;
  /** Past and present days, newest first, with the answers you may see. */
  listHistory(): Promise<Result<HistoryDay[]>>;
  /** Where the shared day rolls over, for both of you. */
  setHomeTimezone(tz: string): Promise<Result<void>>;

  // Daily snapshot. Storage and row rules hide your partner's photo until you've sent yours.
  /** Upload today's photo (both sizes) and record it. One per person per day. */
  uploadSnapshot(
    spaceId: string,
    day: string,
    photo: PhotoUpload,
    clientId: string,
  ): Promise<Result<Snapshot>>;
  /** Every snapshot you may see, newest day first. */
  listSnapshots(): Promise<Result<Snapshot[]>>;
  /** Short-lived (1 hour) links for photo files; paths you may not read are left out. */
  signPhotoUrls(
    bucket: PhotoBucket,
    paths: readonly string[],
  ): Promise<Result<Record<string, string>>>;

  // Scrapbook. Shared by both of you: either may add, edit or delete.
  /** Every entry with its photos, newest day first. */
  listScrapbook(): Promise<Result<ScrapbookEntry[]>>;
  /** Creates an entry (`clientId` makes a retry land once), or updates it when `id` is given. */
  saveEntry(
    spaceId: string,
    input: EntryInput,
    opts: { id?: string; clientId?: string },
  ): Promise<Result<ScrapbookEntry>>;
  /** Deletes the entry, its photo rows and their files. */
  deleteEntry(entry: ScrapbookEntry): Promise<Result<void>>;
  /** Uploads one photo (both sizes) into an entry. `photoId` is chosen by the caller. */
  addEntryPhoto(
    spaceId: string,
    entryId: string,
    photoId: string,
    photo: PhotoUpload,
    sort: number,
  ): Promise<Result<ScrapbookPhoto>>;
  deleteEntryPhoto(photo: ScrapbookPhoto): Promise<Result<void>>;

  // Hearts. The server stamps the sender and space and rate-limits hearts.
  /** Hearts in your space sent at or after `since` (ISO time), oldest first. */
  listPings(since: string): Promise<Result<Ping[]>>;
  /** `clientId` makes a retried send land once. Fails with 'rate_limited' past 30 per 10 min. */
  sendPing(spaceId: string, clientId: string): Promise<Result<Ping>>;

  // Hits and kisses. They wait on the server until the other person has seen them.
  /** Both people's: any not seen yet, and all sent at or after `since` (ISO time), oldest first. */
  listPokes(since: string): Promise<Result<Poke[]>>;
  /** `clientId` makes a retried send land once. Fails with 'rate_limited' past 60 per 10 min. */
  sendPoke(spaceId: string, kind: PokeKind, clientId: string): Promise<Result<void>>;
  markPokesSeen(ids: readonly string[]): Promise<Result<void>>;

  // Bucket list. The server stamps done_at/done_by when an item is checked off.
  /** Every item, by category then sort. */
  listBucket(): Promise<Result<BucketItem[]>>;
  /** `clientId` makes a retried add land once. */
  addBucketItem(
    spaceId: string,
    input: BucketInput & { sort: number },
    clientId: string,
  ): Promise<Result<BucketItem>>;
  updateBucketItem(id: string, patch: BucketPatch): Promise<Result<BucketItem>>;
  deleteBucketItem(id: string): Promise<Result<void>>;

  // Phone push. Each person sees and manages only their own subscriptions.
  /** Saves (or refreshes) this phone's subscription for the signed-in person. */
  savePushSubscription(sub: PushSubscriptionInput): Promise<Result<void>>;
  deletePushSubscription(endpoint: string): Promise<Result<void>>;

  /**
   * Change signals for a space. Each call of `onChange` means "something in `table` changed;
   * refetch". Events carry no data on purpose.
   */
  subscribe(
    spaceId: string,
    onChange: (table: string) => void,
    onStatus: (status: RealtimeStatus) => void,
  ): () => void;
}
