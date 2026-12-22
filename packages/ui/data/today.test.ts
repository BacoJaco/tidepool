import type { SyncState } from '@tidepool/core';
import { describe, expect, it } from 'vitest';
import { afterLooking, isNew, todayNews, type TodayNews } from './today.ts';

const news = (over: Partial<TodayNews> = {}): TodayNews => ({
  day: '2026-12-22',
  answer: false,
  snap: false,
  touch: 0,
  ...over,
});

describe('what is new today', () => {
  it('is nothing on a quiet day', () => {
    expect(isNew(news(), null)).toBe(false);
  });

  it('is an answer, a snapshot or a touch you have not seen', () => {
    const seen = news({ snap: true, touch: 5 });
    expect(isNew(news({ snap: true, touch: 5 }), seen)).toBe(false);
    expect(isNew(news({ snap: true, touch: 6 }), seen)).toBe(true);
    expect(isNew(news({ snap: true, touch: 5, answer: true }), seen)).toBe(true);
  });

  it('starts again the next day', () => {
    const seen = news({ day: '2026-12-21', answer: true, snap: true, touch: 5 });
    expect(isNew(news({ snap: true }), seen)).toBe(true);
    expect(isNew(news(), seen)).toBe(false);
  });

  it('only counts the part you opened as seen', () => {
    const all = news({ answer: true, snap: true, touch: 5 });
    expect(isNew(all, afterLooking(all, null, 'today'))).toBe(false);
    const snapOnly = afterLooking(all, null, 'snap');
    expect(snapOnly).toEqual(news({ snap: true }));
    expect(isNew(all, afterLooking(all, snapOnly, 'question'))).toBe(true);
  });

  it("counts your partner's hearts, kisses and hits from today, not yours", () => {
    const now = new Date('2026-12-22T20:00:00Z');
    const at = (createdBy: string, createdAt: string) => ({ createdBy, createdAt });
    const state = {
      today: { day: '2026-12-22', partnerAnswer: null, partnerSnapped: false },
      session: { userId: 'me' },
      me: { timezone: 'UTC' },
      pings: [at('them', '2026-12-21T23:00:00Z'), at('me', '2026-12-22T19:00:00Z')],
      recentPokes: [] as unknown[],
    };
    const touch = () => todayNews(state as unknown as SyncState, now)?.touch;
    expect(touch()).toBe(0);
    state.recentPokes.push(at('them', '2026-12-22T18:00:00Z'));
    expect(touch()).toBe(Date.parse('2026-12-22T18:00:00Z'));
  });
});
