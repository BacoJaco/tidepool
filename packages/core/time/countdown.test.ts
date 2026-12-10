import { describe, expect, it } from 'vitest';
import type { SpaceEvent } from '../datasource/types.ts';
import { countdown, nextEvent, pastEvents, upcomingEvents } from './countdown.ts';

const now = new Date('2026-12-10T12:00:00Z');
const ev = (id: string, startsAt: string): SpaceEvent => ({
  id,
  createdBy: 'u',
  title: id,
  startsAt,
  kind: 'visit',
});

describe('countdown', () => {
  it('shows the two biggest units', () => {
    expect(countdown('2026-12-22T16:30:00Z', now)).toBe('12d 4h');
    expect(countdown('2026-12-12T12:00:00Z', now)).toBe('2d');
    expect(countdown('2026-12-10T15:12:00Z', now)).toBe('3h 12m');
    expect(countdown('2026-12-10T14:00:00Z', now)).toBe('2h');
    expect(countdown('2026-12-10T12:12:30Z', now)).toBe('12m');
    expect(countdown('2026-12-10T12:00:20Z', now)).toBe('<1m');
  });

  it('picks the soonest future event and splits past from upcoming', () => {
    const events = [
      ev('past', '2026-12-01T00:00:00Z'),
      ev('later', '2027-01-05T00:00:00Z'),
      ev('soon', '2026-12-20T00:00:00Z'),
    ];
    expect(nextEvent(events, now)?.id).toBe('soon');
    expect(nextEvent([events[0]!], now)).toBeNull();
    expect(upcomingEvents(events, now).map((e) => e.id)).toEqual(['soon', 'later']);
    expect(pastEvents(events, now).map((e) => e.id)).toEqual(['past']);
  });
});
