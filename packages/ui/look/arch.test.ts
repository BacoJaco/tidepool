import { describe, expect, it } from 'vitest';
import { ARCH, ARCH_H, ARCH_W } from './arch.ts';

const pixels = (d: string) =>
  [...d.matchAll(/M(\d+) (\d+)h/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
const mirrored = (d: string) =>
  pixels(d)
    .map(([x, y]) => `${ARCH_W - 1 - x},${y}`)
    .sort();
const plain = (d: string) =>
  pixels(d)
    .map(([x, y]) => `${x},${y}`)
    .sort();

describe('the rainbow of actions', () => {
  it('stays inside its box and reaches every side', () => {
    const all = pixels(ARCH.line);
    const xs = all.map(([x]) => x);
    const ys = all.map(([, y]) => y);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([0, ARCH_W - 1]);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([0, ARCH_H - 1]);
  });

  it('is the same on both sides', () => {
    expect(mirrored(ARCH.line)).toEqual(plain(ARCH.line));
    expect(mirrored(ARCH.rule)).toEqual(plain(ARCH.rule));
    expect(mirrored(ARCH.parts[0]!.fill)).toEqual(plain(ARCH.parts[2]!.fill));
  });

  it('gives every pixel to one part, with each whole icon on its own part', () => {
    const owner = new Map<string, number>();
    ARCH.parts.forEach((p, i) =>
      pixels(p.fill).forEach(([x, y]) => {
        expect(owner.has(`${x},${y}`)).toBe(false);
        owner.set(`${x},${y}`, i);
      }),
    );
    const edge = new Set(plain(ARCH.line + ARCH.rule));
    ARCH.parts.forEach((p, i) => {
      for (const dx of [-5, 0, 4])
        for (const dy of [-5, 0, 4]) {
          if (dx && dy) continue; // the icons have empty corners
          const at = `${p.x + dx},${p.y + dy}`;
          expect(owner.get(at)).toBe(i);
          expect(edge.has(at)).toBe(false);
        }
    });
  });
});
