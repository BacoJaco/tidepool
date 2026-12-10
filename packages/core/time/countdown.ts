// "Next visit · 12d 4h": the soonest upcoming event and how far away it is.

import type { SpaceEvent } from '../datasource/types.ts';

/** The soonest event that hasn't started yet. */
export function nextEvent(events: readonly SpaceEvent[], now: Date): SpaceEvent | null {
  const t = now.getTime();
  let best: SpaceEvent | null = null;
  for (const e of events) {
    const s = Date.parse(e.startsAt);
    if (s > t && (best === null || s < Date.parse(best.startsAt))) best = e;
  }
  return best;
}

/** Compact time left: "12d 4h", "3h 12m", "12m", or "<1m". */
export function countdown(startsAt: string, now: Date): string {
  const mins = Math.floor((Date.parse(startsAt) - now.getTime()) / 60_000);
  if (mins < 1) return '<1m';
  const d = Math.floor(mins / 1440);
  const h = Math.floor((mins % 1440) / 60);
  const m = mins % 60;
  if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
}

/** Events that already started, newest first (the archive). */
export function pastEvents(events: readonly SpaceEvent[], now: Date): SpaceEvent[] {
  const t = now.getTime();
  return events
    .filter((e) => Date.parse(e.startsAt) <= t)
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
}

/** Events still to come, soonest first. */
export function upcomingEvents(events: readonly SpaceEvent[], now: Date): SpaceEvent[] {
  const t = now.getTime();
  return events
    .filter((e) => Date.parse(e.startsAt) > t)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}
