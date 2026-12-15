import { describe, expect, it } from 'vitest';
import type { Profile } from '@tidepool/core';
import {
  answerToastText,
  heartToastText,
  routeHash,
  snapToastText,
  tooltipText,
  trayStateFor,
} from './shell.ts';
import type { SyncState } from '@tidepool/core';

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

describe('heartToastText', () => {
  const turtle = { userId: 't', displayName: 'Sam', avatarId: 'turtle' } as Profile;
  it('names only the sender, and totals a burst', () => {
    expect(heartToastText(turtle, 1, true)).toBe('🐢 is thinking of you');
    expect(heartToastText(turtle, 5, false)).toBe('🐢 sent 5 hearts 💕');
    expect(heartToastText({ ...turtle, avatarId: null }, 1, true)).toBe('Sam is thinking of you');
  });
});

describe('daily question on the desktop', () => {
  const today = {
    day: '2026-12-11',
    prompt: { id: 1, text: 'Q?', category: 'fun' },
    myAnswer: null,
    partnerAnswer: null,
    partnerAnswered: true,
    rolloverAt: '2026-12-12T08:00:00Z',
    mySnapshot: null,
    partnerSnapshot: null,
    partnerSnapped: false,
  };
  const s = { status: 'ready', offline: false, today, pendingAnswer: null } as unknown as SyncState;

  it('shows the unread dot only while it is your turn', () => {
    expect(trayStateFor(s)).toBe('unread');
    const answer = { id: 'a', createdBy: 'me', body: 'A', createdAt: '' };
    expect(trayStateFor({ ...s, today: { ...today, myAnswer: answer } })).toBe('idle');
    expect(trayStateFor({ ...s, pendingAnswer: { day: today.day, body: 'A' } })).toBe('idle');
    expect(trayStateFor({ ...s, today: { ...today, partnerAnswered: false } })).toBe('idle');
    expect(trayStateFor({ ...s, offline: true })).toBe('offline');
    const paused = { code: 'paused', message: '' } as const;
    expect(trayStateFor({ ...s, offline: false, error: paused })).toBe('paused-backend');
  });

  it('also shows the dot while your partner has sent a snapshot and you haven’t', () => {
    const answered = { id: 'a', createdBy: 'me', body: 'A', createdAt: '' };
    const quiet = { ...s, today: { ...today, myAnswer: answered } };
    expect(trayStateFor(quiet)).toBe('idle');
    const snapped = { ...quiet, today: { ...quiet.today, partnerSnapped: true } };
    expect(trayStateFor(snapped)).toBe('unread');
    const snap = {
      id: 's',
      day: today.day,
      createdBy: 'me',
      storagePath: 'p',
      thumbPath: 't',
      width: 1,
      height: 1,
      createdAt: '',
    };
    expect(trayStateFor({ ...snapped, today: { ...snapped.today, mySnapshot: snap } })).toBe(
      'idle',
    );
    expect(snapToastText({ avatarId: 'turtle', displayName: 'Sam' } as Profile)).toBe(
      '🐢 sent today’s snapshot',
    );
  });

  it('never puts the answer in the notification', () => {
    const fish = { userId: 'f', displayName: 'Robin', avatarId: 'fish' } as Profile;
    expect(answerToastText(fish, true)).toBe('🐟 answered today’s question. Your turn!');
    expect(answerToastText(fish, false)).toBe('🐟 answered today’s question');
  });
});
