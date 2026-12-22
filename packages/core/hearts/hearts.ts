// Hearts: today's tally and collapsing a burst of arrivals into few notifications (§10 F4).

import type { Ping, Poke, PokeKind } from '../datasource/types.ts';

/** Midnight at the start of `now`'s day in the given timezone, as epoch ms. */
function startOfDay(now: Date, timeZone: string): number {
  let tz = timeZone;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
  } catch {
    tz = 'UTC';
  }
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => Number(p.find((x) => x.type === type)?.value ?? 0);
  const sinceMidnight = ((get('hour') % 24) * 3600 + get('minute') * 60 + get('second')) * 1000;
  return now.getTime() - now.getMilliseconds() - sinceMidnight;
}

/** Hearts (or hits, or kisses) sent today, in the viewer's timezone, by each of you. */
export function heartsToday(
  pings: readonly Pick<Ping, 'createdBy' | 'createdAt'>[],
  me: string,
  now: Date,
  timeZone: string,
): { mine: number; theirs: number } {
  const from = startOfDay(now, timeZone);
  let mine = 0;
  let theirs = 0;
  for (const p of pings) {
    const at = Date.parse(p.createdAt);
    if (at < from || at > now.getTime() + 60_000) continue;
    if (p.createdBy === me) mine += 1;
    else theirs += 1;
  }
  return { mine, theirs };
}

/** Today's hearts, kisses and hits by each of you. */
export function actionsToday(
  s: {
    readonly pings: readonly Ping[];
    readonly recentPokes: readonly Poke[];
  },
  me: string,
  now: Date,
  timeZone: string,
) {
  const of = (kind: PokeKind) =>
    heartsToday(
      s.recentPokes.filter((p) => p.kind === kind),
      me,
      now,
      timeZone,
    );
  return { heart: heartsToday(s.pings, me, now, timeZone), kiss: of('kiss'), hit: of('hit') };
}

/** When your partner last sent a heart, kiss or hit today, as epoch ms; 0 if they haven't. */
export function lastTouch(
  s: Parameters<typeof actionsToday>[0],
  me: string,
  now: Date,
  timeZone: string,
): number {
  const from = startOfDay(now, timeZone);
  return [...s.pings, ...s.recentPokes]
    .filter((p) => p.createdBy !== me)
    .map((p) => Date.parse(p.createdAt))
    .filter((at) => at >= from)
    .reduce((a, b) => Math.max(a, b), 0);
}

export const BURST_MS = 60_000;

/**
 * The first heart after a quiet spell is announced at once. Any more within the next minute are
 * gathered and announced once, as a total, when the minute is up. So a flurry of 20 taps makes
 * two notifications, not twenty.
 */
export class HeartBurst {
  #open = false;
  #total = 0;
  #extra = 0;

  constructor(
    private readonly announce: (total: number, first: boolean) => void,
    private readonly schedule: (fn: () => void, ms: number) => unknown = setTimeout,
  ) {}

  arrive(count: number): void {
    if (count <= 0) return;
    if (this.#open) {
      this.#total += count;
      this.#extra += count;
      return;
    }
    this.#open = true;
    this.#total = count;
    this.#extra = 0;
    this.announce(count, true);
    this.schedule(() => {
      if (this.#extra > 0) this.announce(this.#total, false);
      this.#open = false;
    }, BURST_MS);
  }
}
