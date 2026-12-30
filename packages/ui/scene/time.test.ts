import { describe, expect, it } from 'vitest';
import { isAsleep, isBirthday, phaseAt, seasonAt } from './time.ts';

const at = (iso: string) => new Date(iso);

describe('phaseAt', () => {
  it('follows the local clock of the given time zone', () => {
    expect(phaseAt(at('2026-06-01T13:00:00Z'), 'UTC')).toBe('day');
    expect(phaseAt(at('2026-06-01T06:30:00Z'), 'UTC')).toBe('dawn');
    expect(phaseAt(at('2026-06-01T18:00:00Z'), 'UTC')).toBe('dusk');
    expect(phaseAt(at('2026-06-01T23:30:00Z'), 'UTC')).toBe('night');
    // 13:00 UTC is 06:00 in Los Angeles (PDT).
    expect(phaseAt(at('2026-06-01T13:00:00Z'), 'America/Los_Angeles')).toBe('dawn');
  });

  it('falls back to UTC for an unknown zone', () => {
    expect(phaseAt(at('2026-06-01T13:00:00Z'), 'Not/AZone')).toBe('day');
  });
});

describe('seasonAt', () => {
  it('uses meteorological seasons', () => {
    expect(seasonAt(at('2026-01-15T12:00:00Z'), 'UTC', 45)).toBe('winter');
    expect(seasonAt(at('2026-04-15T12:00:00Z'), 'UTC', 45)).toBe('spring');
    expect(seasonAt(at('2026-07-15T12:00:00Z'), 'UTC', 45)).toBe('summer');
    expect(seasonAt(at('2026-10-15T12:00:00Z'), 'UTC', 45)).toBe('autumn');
    expect(seasonAt(at('2026-12-15T12:00:00Z'), 'UTC', null)).toBe('winter');
  });

  it('flips for the southern hemisphere', () => {
    expect(seasonAt(at('2026-07-15T12:00:00Z'), 'UTC', -33)).toBe('winter');
    expect(seasonAt(at('2026-01-15T12:00:00Z'), 'UTC', -33)).toBe('summer');
  });
});

describe('isAsleep', () => {
  it('handles windows that cross midnight', () => {
    expect(isAsleep(at('2026-06-01T23:30:00Z'), 'UTC', '23:00', '07:00')).toBe(true);
    expect(isAsleep(at('2026-06-01T03:00:00Z'), 'UTC', '23:00', '07:00')).toBe(true);
    expect(isAsleep(at('2026-06-01T07:00:00Z'), 'UTC', '23:00', '07:00')).toBe(false);
    expect(isAsleep(at('2026-06-01T12:00:00Z'), 'UTC', '23:00', '07:00')).toBe(false);
  });

  it('handles same-day windows and defaults', () => {
    expect(isAsleep(at('2026-06-01T14:00:00Z'), 'UTC', '13:00', '15:00')).toBe(true);
    expect(isAsleep(at('2026-06-01T02:00:00Z'), 'UTC', null, null)).toBe(true);
    expect(isAsleep(at('2026-06-01T02:00:00Z'), 'UTC', '09:00', '09:00')).toBe(false);
  });
});

describe('isBirthday', () => {
  const chicago = { birthday: '03-05', timezone: 'America/Chicago' };

  it('lasts from midnight to midnight where they are', () => {
    expect(isBirthday(at('2027-03-05T05:59:00Z'), chicago)).toBe(false);
    expect(isBirthday(at('2027-03-05T06:00:00Z'), chicago)).toBe(true);
    expect(isBirthday(at('2027-03-06T05:59:00Z'), chicago)).toBe(true);
    expect(isBirthday(at('2027-03-06T06:00:00Z'), chicago)).toBe(false);
  });

  it('comes back every year, and never without a date', () => {
    expect(isBirthday(at('2028-03-05T18:00:00Z'), chicago)).toBe(true);
    expect(isBirthday(at('2027-03-05T18:00:00Z'), { timezone: 'UTC' })).toBe(false);
    expect(isBirthday(at('2027-03-05T18:00:00Z'), null)).toBe(false);
  });
});
