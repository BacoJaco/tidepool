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
  };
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
