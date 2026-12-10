import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, parseTheme } from './theme.ts';

describe('parseTheme', () => {
  it('defaults to the fish staying in the water', () => {
    expect(parseTheme({})).toEqual(DEFAULT_THEME);
    expect(DEFAULT_THEME.fishBall).toBe(false);
  });

  it('reads the ball setting', () => {
    expect(parseTheme({ fishBall: true })).toEqual({ fishBall: true });
  });

  it('ignores junk and non-boolean values', () => {
    for (const raw of [null, undefined, 'x', 3, [true], { fishBall: 'true' }, { fishBall: 1 }]) {
      expect(parseTheme(raw)).toEqual(DEFAULT_THEME);
    }
    expect(parseTheme({ fishBall: true, extra: 1 })).toEqual({ fishBall: true });
  });
});
