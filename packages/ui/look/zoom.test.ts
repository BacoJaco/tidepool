import { describe, expect, it } from 'vitest';
import { pixelSize } from './look.ts';
import { ZOOMS, zoomFor } from './zoom.ts';

const press = (key: string, zoom: number, mod = {}) =>
  zoomFor({ key, ctrlKey: true, altKey: false, metaKey: false, ...mod }, zoom);

describe('zoom', () => {
  it('steps with Ctrl and +/-, stops at the ends, and resets with 0', () => {
    expect(press('=', 1)).toBe(1.25);
    expect(press('+', 1)).toBe(1.25);
    expect(press('-', 1)).toBe(0.75);
    expect(press('-', 0.75)).toBe(0.75);
    expect(press('+', 1.75)).toBe(1.75);
    expect(press('0', 1.5)).toBe(1);
  });

  it('ignores other keys and typing without Ctrl', () => {
    expect(press('a', 1)).toBeNull();
    expect(press('-', 1, { ctrlKey: false })).toBeNull();
    expect(press('-', 1, { altKey: true })).toBeNull();
  });

  it('changes the size at every step on common display scalings', () => {
    for (const dpr of [1, 1.25, 1.5, 1.75, 2, 2.5, 3]) {
      const sizes = ZOOMS.map((z) => pixelSize(dpr, 1.25 * z, 1920, 1080));
      expect(
        [...new Set(sizes)].sort((a, b) => a - b),
        `at ${dpr}`,
      ).toEqual(sizes);
    }
  });
});
