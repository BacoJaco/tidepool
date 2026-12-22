import { describe, expect, it } from 'vitest';
import type { BucketItem } from '../datasource/types.ts';
import { countdown, nextPlan } from './countdown.ts';

const now = new Date('2026-12-10T12:00:00Z');
const plan = (title: string, dueAt: string | null) =>
  ({ id: title, title, dueAt, done: false }) as BucketItem;

describe('countdown', () => {
  it('shows the two biggest units', () => {
    expect(countdown('2026-12-22T16:30:00Z', now)).toBe('12d 4h');
    expect(countdown('2026-12-12T12:00:00Z', now)).toBe('2d');
    expect(countdown('2026-12-10T15:12:00Z', now)).toBe('3h 12m');
    expect(countdown('2026-12-10T14:00:00Z', now)).toBe('2h');
    expect(countdown('2026-12-10T12:12:30Z', now)).toBe('12m');
    expect(countdown('2026-12-10T12:00:20Z', now)).toBe('<1m');
  });

  it('picks the soonest plan still to come', () => {
    const items = [
      plan('past', '2026-12-01T00:00:00Z'),
      plan('later', '2027-01-05T00:00:00Z'),
      plan('soon', '2026-12-20T00:00:00Z'),
      plan('idea', null),
    ];
    expect(nextPlan(items, now)).toEqual({ title: 'soon', startsAt: '2026-12-20T00:00:00Z' });
    expect(nextPlan([items[0]!, items[3]!], now)).toBeNull();
  });
});
