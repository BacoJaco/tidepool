// Who gets a phone push, and what it says. No imports, so the notify function (Deno) and the
// tests (Node) share it. Prefs parsing mirrors packages/core/profile/prefs.ts; a test checks the
// two agree.
//
// Lock screens are public: the text never contains answers, notes, titles or photos.

export type PushKind = 'heart' | 'answer' | 'snap' | 'memory' | 'bucket' | 'nudge';
export const PUSH_KINDS: readonly PushKind[] = [
  'heart',
  'answer',
  'snap',
  'memory',
  'bucket',
  'nudge',
];

export interface PushPrefs {
  readonly heartPush: boolean;
  readonly answerPush: boolean;
  readonly snapPush: boolean;
  readonly memoryPush: boolean;
  readonly bucketPush: boolean;
  readonly nudgeAt: string | null;
  readonly pausedUntil: string | null;
}

export interface Quiet {
  readonly start: string;
  readonly end: string;
}

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DEFAULTS: PushPrefs = {
  heartPush: true,
  answerPush: true,
  snapPush: true,
  memoryPush: true,
  bucketPush: false,
  nudgeAt: null,
  pausedUntil: null,
};
const DEFAULT_QUIET: Quiet = { start: '23:00', end: '08:00' };

const obj = (raw: unknown): Record<string, unknown> =>
  raw !== null && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

export function parsePushPrefs(raw: unknown): PushPrefs {
  const o = obj(raw);
  const nudge = o['nudgeAt'];
  const paused = o['pausedUntil'];
  return {
    heartPush: bool(o['heartPush'], DEFAULTS.heartPush),
    answerPush: bool(o['answerPush'], DEFAULTS.answerPush),
    snapPush: bool(o['snapPush'], DEFAULTS.snapPush),
    memoryPush: bool(o['memoryPush'], DEFAULTS.memoryPush),
    bucketPush: bool(o['bucketPush'], DEFAULTS.bucketPush),
    nudgeAt: typeof nudge === 'string' && HM.test(nudge) ? nudge : null,
    pausedUntil: typeof paused === 'string' && !Number.isNaN(Date.parse(paused)) ? paused : null,
  };
}

export function parseQuiet(raw: unknown): Quiet {
  const o = obj(raw);
  const t = (v: unknown, d: string) => (typeof v === 'string' && HM.test(v) ? v : d);
  return { start: t(o['start'], DEFAULT_QUIET.start), end: t(o['end'], DEFAULT_QUIET.end) };
}

export function inQuiet(q: Quiet, date: Date, timeZone: string): boolean {
  if (q.start === q.end) return false;
  const fmt = (tz: string) =>
    new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: tz,
    }).format(date);
  let hm: string;
  try {
    hm = fmt(timeZone);
  } catch {
    hm = fmt('UTC');
  }
  return q.start < q.end ? hm >= q.start && hm < q.end : hm >= q.start || hm < q.end;
}

const PREF: Record<PushKind, keyof PushPrefs | null> = {
  heart: 'heartPush',
  answer: 'answerPush',
  snap: 'snapPush',
  memory: 'memoryPush',
  bucket: 'bucketPush',
  nudge: null,
};

/** Whether this person should get a push for `kind` right now. */
export function shouldPush(
  kind: PushKind,
  prefs: PushPrefs,
  quiet: Quiet,
  timeZone: string,
  now: Date,
): boolean {
  if (prefs.pausedUntil && Date.parse(prefs.pausedUntil) > now.getTime()) return false;
  if (inQuiet(quiet, now, timeZone)) return false;
  const key = PREF[kind];
  if (key === null) return prefs.nudgeAt !== null;
  return prefs[key] === true;
}

const EMOJI: Record<string, string> = { fish: '🐟', turtle: '🐢' };

export interface PushMessage {
  readonly title: string;
  readonly body: string;
  /** Same tag replaces the earlier notification (e.g. a burst of hearts shows once). */
  readonly tag: string;
  /** The phone tab to open when tapped. */
  readonly tab: 'heart' | 'question' | 'snap' | 'glance' | 'add';
}

/**
 * The notification text. `who` is the sender's avatar emoji or, failing that, their display
 * name. `yourTurn` says whether the recipient still has to answer today's question.
 */
export function pushMessage(
  kind: PushKind,
  sender: { avatarId: string | null; displayName: string | null } | null,
  yourTurn = true,
): PushMessage {
  const who =
    (sender?.avatarId && EMOJI[sender.avatarId]) || sender?.displayName?.trim() || 'Your partner';
  const title = 'Tidepool';
  switch (kind) {
    case 'heart':
      return { title, body: `${who} is thinking of you`, tag: 'heart', tab: 'heart' };
    case 'answer':
      return {
        title,
        body: yourTurn
          ? `${who} answered today's question. Your turn!`
          : `${who} answered today's question`,
        tag: 'answer',
        tab: 'question',
      };
    case 'snap':
      return { title, body: `${who} sent today's snapshot`, tag: 'snap', tab: 'snap' };
    case 'memory':
      return { title, body: `${who} added a memory`, tag: 'memory', tab: 'glance' };
    case 'bucket':
      return { title, body: `${who} checked off a bucket-list item`, tag: 'bucket', tab: 'glance' };
    case 'nudge':
      return { title, body: "Today's question is waiting", tag: 'nudge', tab: 'question' };
  }
}
