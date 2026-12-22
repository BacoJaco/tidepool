// Whether today's question and snapshots are finished, and whether you've looked since.

import type { Today } from '@tidepool/core';

/** Both of you have answered and sent a snapshot. A day without a question needs only photos. */
export function todayDone(today: Today | null): boolean {
  if (!today) return false;
  const answers = !today.prompt || (!!today.myAnswer && !!today.partnerAnswer);
  return answers && !!today.mySnapshot && !!today.partnerSnapshot;
}

const SEEN_KEY = 'tidepool.todaySeen';

export function readSeenDay(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
}

export function saveSeenDay(day: string): void {
  try {
    localStorage.setItem(SEEN_KEY, day);
  } catch {
    /* preference only */
  }
}
