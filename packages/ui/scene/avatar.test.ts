import { describe, expect, it } from 'vitest';
import { accentFrom, contrast, designFor, mainColour, ON_ACCENT, paintShift } from './avatar.ts';

describe('paintShift', () => {
  it('moves paint with the fish as it bobs', () => {
    expect([0, 1, 2, 3].map((f) => paintShift('fish', f))).toEqual([0, -1, -1, 0]);
  });

  it('moves paint with the turtle, whose first frame is already raised', () => {
    expect([0, 1, 2, 3].map((f) => paintShift('turtle', f))).toEqual([0, 1, 0, 1]);
    expect(paintShift('turtle', 0, true)).toBe(1);
  });
});

describe('accentFrom', () => {
  const colours = ['#000000', '#ffffff', '#ffff00', '#0000ff', '#4fb0c8', '#8a8a9a', '#3fa88a'];

  it('keeps button text readable whatever colour you pick', () => {
    for (const c of colours) {
      const a = accentFrom(c);
      expect(contrast(a.a, ON_ACCENT), c).toBeGreaterThanOrEqual(6);
      expect(contrast(a.d, '#ffffff'), c).toBeGreaterThanOrEqual(7);
    }
  });

  it('stays close to a colour that already works', () => {
    expect(accentFrom('#ffd75e').s).toBe('#ffd75e');
  });
});

describe('designs', () => {
  const fish = { kind: 'fish' as const, colours: { body: '#4fb0c8' }, paint: {} };

  it('only apply to the character they were made for', () => {
    expect(designFor('fish', fish)).toBe(fish);
    expect(designFor('turtle', fish)).toBeNull();
    expect(mainColour('fish', fish)).toBe('#4fb0c8');
    expect(mainColour('turtle', fish)).toBe('#6c54c8');
  });
});
