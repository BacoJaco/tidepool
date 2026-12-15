import { describe, expect, it } from 'vitest';
import { CHIMES, SCORES } from './chime.ts';

describe('chimes', () => {
  it('are short and soft', () => {
    for (const id of CHIMES) {
      const end = Math.max(...SCORES[id].map((n) => n.at + n.length));
      expect(end).toBeLessThanOrEqual(1);
      for (const n of SCORES[id]) expect(n.level).toBeLessThanOrEqual(1);
    }
  });
});
