// What's new on the Today page, and how much of it you've already looked at on this device.

import { lastTouch, type SyncState } from '@tidepool/core';

export interface TodayNews {
  readonly day: string;
  /** Your partner's answer can be read. */
  readonly answer: boolean;
  /** Your partner has sent a snapshot. */
  readonly snap: boolean;
  /** When your partner's latest heart, kiss or hit of the day was sent; 0 for none. */
  readonly touch: number;
}

type NewsState = Pick<SyncState, 'today' | 'session' | 'me' | 'pings' | 'recentPokes'>;

export function todayNews(s: NewsState, now: Date): TodayNews | null {
  if (!s.today || !s.session || !s.me) return null;
  return {
    day: s.today.day,
    answer: !!s.today.partnerAnswer,
    snap: s.today.partnerSnapped,
    touch: lastTouch(s, s.session.userId, now, s.me.timezone),
  };
}

/** Whether `news` has anything `seen` doesn't. */
export function isNew(news: TodayNews, seen: TodayNews | null): boolean {
  const same = seen?.day === news.day ? seen : null;
  return (
    (news.answer && !same?.answer) || (news.snap && !same?.snap) || news.touch > (seen?.touch ?? 0)
  );
}

export type TodayPart = 'question' | 'snap' | 'today';

/** What you've seen once `news` was shown: all of it, or only the question or snapshots. */
export function afterLooking(news: TodayNews, seen: TodayNews | null, show: TodayPart): TodayNews {
  if (show === 'today') return news;
  const same = seen?.day === news.day ? seen : null;
  return {
    day: news.day,
    answer: show === 'question' ? news.answer : (same?.answer ?? false),
    snap: show === 'snap' ? news.snap : (same?.snap ?? false),
    touch: seen?.touch ?? 0,
  };
}

const SEEN_KEY = 'tidepool.todaySeen';

export function readSeen(): TodayNews | null {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? 'null');
    return v && typeof v === 'object' && 'day' in v ? (v as TodayNews) : null;
  } catch {
    // Blocked storage, or the plain date older versions kept here.
    return null;
  }
}

export function saveSeen(seen: TodayNews): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    /* preference only */
  }
}
