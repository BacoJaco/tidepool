import { describe, expect, it } from 'vitest';
import { iconPath } from './icons.ts';
import { frameURL, GLASS, lookVars, pixelSize } from './look.ts';

const hex = (c: string): [number, number, number] => {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const lum = (c: string) => {
  const [r, g, b] = hex(c).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

describe('frames', () => {
  it('draws an 8×8 frame with transparent corners', () => {
    const url = decodeURIComponent(frameURL({ o: '#000', h: '#fff', f: '#888', s: '#444' }));
    expect(url).toContain("width='8' height='8'");
    expect(url).not.toContain("x='0' y='0'");
    expect(url.match(/<rect/g)).toHaveLength(60);
  });
});

describe('lookVars', () => {
  it('uses dark text by day and light text at night', () => {
    expect(lookVars('day', 'fish', 'turtle')['color-scheme']).toBe('light');
    expect(lookVars('night', 'fish', 'turtle')['color-scheme']).toBe('dark');
  });

  it("colours buttons with your character and tags with your partner's", () => {
    const v = lookVars('night', 'turtle', 'fish');
    expect(v['--accent']).toBe('#a98bff');
    expect(v['--partner']).toBe('#e57ca2');
  });

  it('keeps text readable on the page colour at every time of day (WCAG AA)', () => {
    for (const g of Object.values(GLASS)) {
      expect(contrast(g.ink, g.page)).toBeGreaterThanOrEqual(7);
      expect(contrast(g.soft, g.page)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

it('centres icons on the 12×12 grid', () => {
  expect(iconPath('add')).toMatch(/^M5 1h1v1h-1z/);
});

describe('pixelSize', () => {
  it('lands on whole screen pixels at common scalings', () => {
    for (const dpr of [1, 1.25, 1.5, 1.75, 2, 2.5, 3]) {
      const p = pixelSize(dpr);
      expect(Number.isInteger(Math.round(p * dpr * 1000) / 1000)).toBe(true);
      expect(p * dpr).toBeGreaterThanOrEqual(2);
    }
    expect(pixelSize(1)).toBe(2);
    expect(pixelSize(1.25)).toBeCloseTo(2.4);
    expect(pixelSize(1, 1)).toBe(1);
    expect(pixelSize(1.25, 1)).toBeCloseTo(0.8);
    expect(pixelSize(3, 1)).toBe(1);
  });
});
