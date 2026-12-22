import { describe, expect, it } from 'vitest';
import { CHIMES, EFFECTS, SCORES } from './chime.ts';

describe('chimes', () => {
  it('are short and soft', () => {
    for (const id of CHIMES) {
      const end = Math.max(...SCORES[id].map((n) => n.at + n.length));
      expect(end).toBeLessThanOrEqual(1);
      for (const n of SCORES[id]) expect(n.level).toBeLessThanOrEqual(1);
    }
  });

  it('has very short sounds for a hit and a kiss', () => {
    for (const notes of Object.values(EFFECTS))
      expect(Math.max(...notes.map((n) => n.at + n.length))).toBeLessThanOrEqual(0.3);
  });
});
