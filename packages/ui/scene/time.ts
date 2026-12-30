// What the scene should look like right now, from real profile data: the time of day and season
// where you are, and whether your partner is inside their sleep window where they are.

export type Phase = 'dawn' | 'day' | 'dusk' | 'night';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export type Weather = 'clear' | 'cloudy' | 'rain' | 'fog' | 'wind' | 'rainbow';

function parts(date: Date, timeZone: string): { month: number; day: number; minutes: number } {
  let tz = timeZone;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
  } catch {
    tz = 'UTC';
  }
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => Number(p.find((x) => x.type === type)?.value ?? 0);
  return {
    month: get('month'),
    day: get('day'),
    minutes: (get('hour') % 24) * 60 + get('minute'),
  };
}

/** Dawn 05:00–08:00, day until 17:00, dusk until 20:00, then night. */
export function phaseAt(date: Date, timeZone: string): Phase {
  const h = parts(date, timeZone).minutes / 60;
  if (h >= 5 && h < 8) return 'dawn';
  if (h >= 8 && h < 17) return 'day';
  if (h >= 17 && h < 20) return 'dusk';
  return 'night';
}

const NORTH: readonly Season[] = ['winter', 'spring', 'summer', 'autumn'];

/** Meteorological seasons, flipped for the southern hemisphere. Unknown latitude counts as north. */
export function seasonAt(date: Date, timeZone: string, lat: number | null): Season {
  const m = parts(date, timeZone).month; // 1–12
  const i = Math.floor((m % 12) / 3); // Dec–Feb → 0
  const s = (lat !== null && lat < 0 ? i + 2 : i) % 4;
  return NORTH[s] ?? 'summer';
}

/** From midnight to midnight on their birthday ('MM-DD'), by the clock where they are. */
export function isBirthday(
  date: Date,
  p: { readonly birthday?: string | null; readonly timezone: string } | null,
): boolean {
  if (!p?.birthday) return false;
  const { month, day } = parts(date, p.timezone);
  return p.birthday === `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** Inside the 'HH:MM' sleep window (which may cross midnight). Defaults to 23:00–07:00. */
export function isAsleep(
  date: Date,
  timeZone: string,
  sleepStart: string | null,
  sleepEnd: string | null,
): boolean {
  const now = parts(date, timeZone).minutes;
  const a = toMinutes(sleepStart ?? '23:00');
  const b = toMinutes(sleepEnd ?? '07:00');
  if (a === b) return false;
  return a < b ? now >= a && now < b : now >= a || now < b;
}
