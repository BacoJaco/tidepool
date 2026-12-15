import { describe, expect, it } from 'vitest';
import { isUnlocked, keepsakes } from './accessories.ts';
import { parseTheme } from './theme.ts';

const answer = (by: string) => ({ id: by, createdBy: by, body: 'x', createdAt: '' });
const day = (...by: string[]) => ({
  day: '2026-12-01',
  prompt: {} as never,
  answers: by.map(answer),
});

describe('keepsakes', () => {
  it('counts days you both answered, memories and finished ideas', () => {
    const n = keepsakes({
      history: [day('a', 'b'), day('a'), day('a', 'a'), day('b', 'a')],
      scrapbook: [{}, {}] as never,
      bucket: [{ done: true }, { done: false }] as never,
    });
    expect(n).toBe(2 + 2 + 1);
  });

  it('unlocks by total, never taking anything away', () => {
    expect(isUnlocked('flower', 2)).toBe(false);
    expect(isUnlocked('flower', 3)).toBe(true);
    expect(isUnlocked('crown', 49)).toBe(false);
    expect(isUnlocked('crown', 50)).toBe(true);
  });

  it('stores only real accessories', () => {
    expect(parseTheme({ accessory: 'bow' }).accessory).toBe('bow');
    expect(parseTheme({ accessory: 'jetpack' }).accessory).toBeNull();
    expect(parseTheme({}).bubbles).toBe(true);
    expect(parseTheme({ bubbles: false }).bubbles).toBe(false);
  });
});
