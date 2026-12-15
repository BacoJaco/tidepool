import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NOTIFY,
  DEFAULT_QUIET,
  inQuietHours,
  parseNotifyPrefs,
  parseQuietHours,
} from '../../../packages/core/profile/prefs.ts';
import { inQuiet, parsePushPrefs, parseQuiet, pushMessage, shouldPush } from './push-rules.ts';

const prefs = parsePushPrefs({});
const quiet = parseQuiet({});
const noon = new Date('2026-12-14T20:00:00Z'); // 12:00 in Los Angeles
const LA = 'America/Los_Angeles';

describe('push rules', () => {
  it('reads prefs the same way the app does', () => {
    for (const raw of [
      {},
      null,
      { heartPush: false, bucketPush: true, nudgeAt: '07:30', pausedUntil: '2026-12-15T00:00:00Z' },
      { nudgeAt: '25:00', pausedUntil: 'soon', memoryPush: 'yes' },
    ]) {
      const app = parseNotifyPrefs(raw);
      const server = parsePushPrefs(raw);
      expect(server).toEqual({
        heartPush: app.heartPush,
        answerPush: app.answerPush,
        snapPush: app.snapPush,
        memoryPush: app.memoryPush,
        bucketPush: app.bucketPush,
        nudgeAt: app.nudgeAt,
        pausedUntil: app.pausedUntil,
      });
    }
    expect(parseQuiet({})).toEqual(DEFAULT_QUIET);
    expect(parsePushPrefs({}).bucketPush).toBe(DEFAULT_NOTIFY.bucketPush);
  });

  it('agrees with the app on quiet hours across the day', () => {
    const q = parseQuietHours({ start: '22:30', end: '07:15' });
    for (let m = 0; m < 24 * 60; m += 7) {
      const at = new Date(Date.UTC(2026, 11, 14, 0, m));
      expect(inQuiet(q, at, LA)).toBe(inQuietHours(q, at, LA));
    }
  });

  it('follows the per-kind switches', () => {
    expect(shouldPush('heart', prefs, quiet, LA, noon)).toBe(true);
    expect(shouldPush('bucket', prefs, quiet, LA, noon)).toBe(false);
    expect(shouldPush('heart', { ...prefs, heartPush: false }, quiet, LA, noon)).toBe(false);
    expect(shouldPush('nudge', prefs, quiet, LA, noon)).toBe(false);
    expect(shouldPush('nudge', { ...prefs, nudgeAt: '12:00' }, quiet, LA, noon)).toBe(true);
  });

  it('stays silent in quiet hours and while paused', () => {
    const night = new Date('2026-12-15T07:00:00Z'); // 23:00 in Los Angeles
    expect(shouldPush('heart', prefs, quiet, LA, night)).toBe(false);
    const paused = { ...prefs, pausedUntil: '2026-12-14T21:00:00Z' };
    expect(shouldPush('heart', paused, quiet, LA, noon)).toBe(false);
    expect(shouldPush('heart', paused, quiet, LA, new Date('2026-12-14T21:01:00Z'))).toBe(true);
  });

  it('never puts content in the text', () => {
    const fish = { avatarId: 'fish', displayName: 'Jacob' };
    expect(pushMessage('heart', fish).body).toBe('🐟 is thinking of you');
    expect(pushMessage('answer', fish, true).body).toBe("🐟 answered today's question. Your turn!");
    expect(pushMessage('answer', fish, false).body).toBe("🐟 answered today's question");
    expect(pushMessage('snap', { avatarId: 'crab', displayName: 'Sam' }).body).toBe(
      "Sam sent today's snapshot",
    );
    expect(pushMessage('memory', null).body).toBe('Your partner added a memory');
    expect(pushMessage('nudge', null).tab).toBe('question');
  });
});
