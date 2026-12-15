import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NOTIFY,
  DEFAULT_QUIET,
  inQuietHours,
  parseNotifyPrefs,
  parseQuietHours,
  isPaused,
  nextLocalTime,
} from './prefs.ts';

describe('notification prefs', () => {
  it('defaults everything on and keeps valid choices', () => {
    expect(parseNotifyPrefs({})).toEqual(DEFAULT_NOTIFY);
    expect(parseNotifyPrefs({ heartSound: false, junk: 1 })).toEqual({
      ...DEFAULT_NOTIFY,
      heartSound: false,
    });
    expect(parseNotifyPrefs('nope')).toEqual(DEFAULT_NOTIFY);
    expect(parseNotifyPrefs({ chime: 'drops', volume: 0.2 })).toMatchObject({
      chime: 'drops',
      volume: 0.2,
    });
    expect(parseNotifyPrefs({ chime: 'airhorn', volume: 7 })).toMatchObject({
      chime: 'bloop',
      volume: 0.6,
    });
  });

  it('accepts only real HH:MM times for quiet hours', () => {
    expect(parseQuietHours(null)).toEqual(DEFAULT_QUIET);
    expect(parseQuietHours({ start: '22:30', end: '7:00' })).toEqual({
      start: '22:30',
      end: DEFAULT_QUIET.end,
    });
    expect(parseQuietHours({ start: '25:00', end: '06:00' })).toEqual({
      start: DEFAULT_QUIET.start,
      end: '06:00',
    });
  });
});

describe('inQuietHours', () => {
  const at = (iso: string) => new Date(iso);
  it('handles windows across midnight in the given timezone', () => {
    const q = { start: '23:00', end: '08:00' };
    expect(inQuietHours(q, at('2026-12-10T07:30:00Z'), 'UTC')).toBe(true);
    expect(inQuietHours(q, at('2026-12-10T08:00:00Z'), 'UTC')).toBe(false);
    expect(inQuietHours(q, at('2026-12-10T23:15:00Z'), 'UTC')).toBe(true);
    // 23:30 UTC is 18:30 in New York.
    expect(inQuietHours(q, at('2026-12-10T23:30:00Z'), 'America/New_York')).toBe(false);
  });

  it('handles same-day windows and an empty window', () => {
    expect(inQuietHours({ start: '13:00', end: '15:00' }, at('2026-12-10T14:00:00Z'), 'UTC')).toBe(
      true,
    );
    expect(inQuietHours({ start: '08:00', end: '08:00' }, at('2026-12-10T08:00:00Z'), 'UTC')).toBe(
      false,
    );
  });
});

describe('pause helpers', () => {
  it('finds the next local wall-clock time, across midnight and DST', () => {
    const la = 'America/Los_Angeles';
    // 12:00 in LA → 08:00 tomorrow.
    expect(nextLocalTime('08:00', la, new Date('2026-12-14T20:00:00Z')).toISOString()).toBe(
      '2026-12-15T16:00:00.000Z',
    );
    // 02:00 in LA → 08:00 the same day.
    expect(nextLocalTime('08:00', la, new Date('2026-12-14T10:00:00Z')).toISOString()).toBe(
      '2026-12-14T16:00:00.000Z',
    );
    // The night clocks go forward (8 March 2026): 08:00 PDT is 15:00 UTC.
    expect(nextLocalTime('08:00', la, new Date('2026-03-08T06:00:00Z')).toISOString()).toBe(
      '2026-03-08T15:00:00.000Z',
    );
  });

  it('is paused only until the stored time', () => {
    const p = { pausedUntil: '2026-12-14T21:00:00Z' };
    expect(isPaused(p, new Date('2026-12-14T20:59:00Z'))).toBe(true);
    expect(isPaused(p, new Date('2026-12-14T21:00:00Z'))).toBe(false);
    expect(isPaused({ pausedUntil: null }, new Date())).toBe(false);
  });
});
