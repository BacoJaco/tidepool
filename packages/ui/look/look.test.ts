import { describe, expect, it } from 'vitest';
import { iconPath } from './icons.ts';
import { frameURL, PAPER, lookVars, pixelSize } from './look.ts';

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
    for (const g of Object.values(PAPER)) {
      expect(contrast(g.ink, g.page)).toBeGreaterThanOrEqual(7);
      expect(contrast(g.soft, g.page)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps text readable on panels and in fields', () => {
    for (const phase of Object.keys(PAPER) as (keyof typeof PAPER)[])
      for (const [me, partner] of [
        ['fish', 'turtle'],
        ['turtle', 'fish'],
      ] as const) {
        const v = lookVars(phase, me, partner);
        for (const bg of [PAPER[phase].fill, PAPER[phase].fld])
          for (const ink of ['--ink', '--ink-soft', '--accent-strong', '--partner-strong'])
            expect(contrast(v[ink]!, bg), `${ink} at ${phase}`).toBeGreaterThanOrEqual(4.5);
      }
  });
});

it('centres icons on the 12×12 grid', () => {
  expect(iconPath('add')).toMatch(/^M5 1h1v1h-1z/);
});

describe('pixelSize', () => {
  it('stays close to the size asked for at any display scaling, never under one screen pixel', () => {
    for (const dpr of [1, 1.25, 1.5, 1.75, 2, 2.5, 3]) {
      const p = pixelSize(dpr, 1.25);
      expect(Number.isInteger(Math.round(p * dpr * 4000) / 1000)).toBe(true);
      expect(Math.abs(p - 1.25)).toBeLessThanOrEqual(0.125);
    }
    expect(pixelSize(1.25, 1.25)).toBeCloseTo(1.2);
    expect(pixelSize(3, 1)).toBe(1);
    expect(pixelSize(1, 0.5)).toBe(1);
  });

  it('is held down in small windows', () => {
    expect(pixelSize(1, 2.5, 1100, 750)).toBe(2.5);
    expect(pixelSize(1, 2.5, 600, 750)).toBe(2);
    expect(pixelSize(1, 2.5, 1100, 420)).toBe(1.5);
    expect(pixelSize(1, 1.25, 200, 200)).toBe(1);
    expect(pixelSize(1, 2.5, 760, 1120, [380, 560])).toBe(2);
  });
});
