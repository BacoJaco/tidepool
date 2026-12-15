// Per-person notification choices (§11), stored in profiles.notify_prefs and
// profiles.quiet_hours. Unknown or bad values fall back to the defaults.

export interface NotifyPrefs {
  /** Show a desktop toast when a heart arrives. */
  readonly heartToast: boolean;
  /** Play a chime (never during quiet hours). */
  readonly heartSound: boolean;
  /** Animate the tray icon. */
  readonly heartTray: boolean;
  /** Show a desktop toast when your partner answers the daily question. */
  readonly answerToast: boolean;
  /** Show a desktop toast when your partner sends today's snapshot. */
  readonly snapToast: boolean;
  /** Phone push for each kind of event. */
  readonly heartPush: boolean;
  readonly answerPush: boolean;
  readonly snapPush: boolean;
  readonly memoryPush: boolean;
  readonly bucketPush: boolean;
  /** "Today's question is waiting" at this local time ('HH:MM'), or null for never. */
  readonly nudgeAt: string | null;
  /** Everything stays silent until this time (ISO), or null. */
  readonly pausedUntil: string | null;
  /** Which chime plays for a heart. */
  readonly chime: 'bloop' | 'bell' | 'drops';
  /** Chime volume, 0–1. */
  readonly volume: number;
}

export interface QuietHours {
  /** 'HH:MM' local time. Equal start and end means no quiet hours. */
  readonly start: string;
  readonly end: string;
}

export const DEFAULT_NOTIFY: NotifyPrefs = {
  heartToast: true,
  heartSound: true,
  heartTray: true,
  answerToast: true,
  snapToast: true,
  heartPush: true,
  answerPush: true,
  snapPush: true,
  memoryPush: true,
  bucketPush: false,
  nudgeAt: null,
  pausedUntil: null,
  chime: 'bloop',
  volume: 0.6,
};
export const DEFAULT_QUIET: QuietHours = { start: '23:00', end: '08:00' };

const obj = (raw: unknown): Record<string, unknown> =>
  raw !== null && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const time = (v: unknown, fallback: string) =>
  typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : fallback;

export function parseNotifyPrefs(raw: unknown): NotifyPrefs {
  const o = obj(raw);
  return {
    heartToast: bool(o['heartToast'], DEFAULT_NOTIFY.heartToast),
    heartSound: bool(o['heartSound'], DEFAULT_NOTIFY.heartSound),
    heartTray: bool(o['heartTray'], DEFAULT_NOTIFY.heartTray),
    answerToast: bool(o['answerToast'], DEFAULT_NOTIFY.answerToast),
    snapToast: bool(o['snapToast'], DEFAULT_NOTIFY.snapToast),
    heartPush: bool(o['heartPush'], DEFAULT_NOTIFY.heartPush),
    answerPush: bool(o['answerPush'], DEFAULT_NOTIFY.answerPush),
    snapPush: bool(o['snapPush'], DEFAULT_NOTIFY.snapPush),
    memoryPush: bool(o['memoryPush'], DEFAULT_NOTIFY.memoryPush),
    bucketPush: bool(o['bucketPush'], DEFAULT_NOTIFY.bucketPush),
    nudgeAt: typeof o['nudgeAt'] === 'string' ? time(o['nudgeAt'], '') || null : null,
    pausedUntil:
      typeof o['pausedUntil'] === 'string' && !Number.isNaN(Date.parse(o['pausedUntil']))
        ? o['pausedUntil']
        : null,
    chime:
      o['chime'] === 'bell' || o['chime'] === 'drops' || o['chime'] === 'bloop'
        ? o['chime']
        : DEFAULT_NOTIFY.chime,
    volume:
      typeof o['volume'] === 'number' && o['volume'] >= 0 && o['volume'] <= 1
        ? o['volume']
        : DEFAULT_NOTIFY.volume,
  };
}

/** True while notifications are paused. */
export function isPaused(prefs: Pick<NotifyPrefs, 'pausedUntil'>, now: Date): boolean {
  return prefs.pausedUntil !== null && Date.parse(prefs.pausedUntil) > now.getTime();
}

/**
 * When a pause ends: in an hour, or "tomorrow morning", the end of quiet hours (08:00 when
 * there are none). Null resumes now.
 */
export function pauseUntil(
  kind: 'hour' | 'tomorrow' | null,
  quiet: QuietHours,
  timeZone: string,
  now: Date,
): string | null {
  if (kind === 'hour') return new Date(now.getTime() + 3_600_000).toISOString();
  if (kind === 'tomorrow')
    return nextLocalTime(
      quiet.start === quiet.end ? '08:00' : quiet.end,
      timeZone,
      now,
    ).toISOString();
  return null;
}

/** The next time the wall clock in `timeZone` shows `hm` ('HH:MM'), after `now`. */
export function nextLocalTime(hm: string, timeZone: string, now: Date): Date {
  const [h, m] = hm.split(':').map(Number) as [number, number];
  // The zone's offset at a moment, in ms (local wall time minus UTC).
  const offset = (at: Date) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
        .formatToParts(at)
        .map((x) => [x.type, x.value]),
    );
    const wall = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!);
    return wall - Math.floor(at.getTime() / 1000) * 1000;
  };
  const local = new Date(now.getTime() + offset(now));
  let target = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), h, m);
  if (target <= local.getTime()) target += 86_400_000;
  // Convert back with the offset at the target (it differs across a DST change).
  const guess = new Date(target - offset(now));
  return new Date(target - offset(guess));
}

export function parseQuietHours(raw: unknown): QuietHours {
  const o = obj(raw);
  return { start: time(o['start'], DEFAULT_QUIET.start), end: time(o['end'], DEFAULT_QUIET.end) };
}

/** Whether `date` falls inside the quiet hours, in the given timezone. */
export function inQuietHours(q: QuietHours, date: Date, timeZone: string): boolean {
  if (q.start === q.end) return false;
  let hm: string;
  try {
    hm = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone,
    }).format(date);
  } catch {
    hm = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: 'UTC',
    }).format(date);
  }
  return q.start < q.end ? hm >= q.start && hm < q.end : hm >= q.start || hm < q.end;
}
