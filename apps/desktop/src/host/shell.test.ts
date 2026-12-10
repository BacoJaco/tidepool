import { describe, expect, it } from 'vitest';
import type { Profile } from '@tidepool/core';
import { routeHash, tooltipText } from './shell.ts';

describe('tray tooltip', () => {
  const partner = { avatarId: 'turtle', displayName: 'Sam', timezone: 'Asia/Tokyo' } as Profile;
  const noon = new Date('2026-06-01T03:00:00Z');

  it("shows the partner's local time", () => {
    expect(tooltipText(partner, noon)).toMatch(/^Tidepool · 🐢 12:00/);
  });

  it('copes with no partner or a bad timezone', () => {
    expect(tooltipText(null, noon)).toBe('Tidepool');
    expect(tooltipText({ ...partner, timezone: 'Nowhere/Land' }, noon)).toBe('Tidepool · 🐢');
  });
});

it('turns routes into hashes', () => {
  expect(routeHash('settings')).toBe('#/settings');
});
