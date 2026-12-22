// "Next visit · 12d 4h": the soonest plan and how far away it is.

import { comingUp } from '../bucket/bucket.ts';
import type { BucketItem } from '../datasource/types.ts';

export interface NextPlan {
  readonly title: string;
  readonly startsAt: string;
}

/** The soonest plan that hasn't started yet. */
export function nextPlan(items: readonly BucketItem[], now: Date): NextPlan | null {
  const plan = comingUp(items, now)[0];
  return plan ? { title: plan.title, startsAt: plan.dueAt } : null;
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
