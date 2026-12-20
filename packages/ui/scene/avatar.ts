// The canvas-free half of drawing your own design: how painted pixels follow the sprite's bob,
// and the button colours that go with a new main colour.
import { AVATAR_PARTS, colourOf, type AvatarDesign } from '@tidepool/core/avatar';
import type { Kind } from './sprites.ts';
import { mix, rgb } from './util.ts';

/** Rows a sprite frame is shifted from its first frame, so paint moves with the body. */
export function paintShift(kind: Kind, frame: number, tuck = false): number {
  const f = frame & 3;
  if (kind === 'fish') return f === 1 || f === 2 ? -1 : 0;
  const step = tuck ? 1 : f;
  // The turtle's first frame is already raised a row.
  return (step % 2 ? 0 : -1) + 1;
}

/** A design only counts for the character it was made for. */
export function designFor(kind: Kind, d: AvatarDesign | null | undefined): AvatarDesign | null {
  return d && d.kind === kind ? d : null;
}

const lum = (c: string): number => {
  const [r, g, b] = rgb(c).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function contrast(a: string, b: string): number {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Text on buttons (dark) and the light page colour that strong accents sit on. */
export const ON_ACCENT = '#241634';
const LIGHT_PAGE = '#ffffff';

/** Step `c` toward `to` until `ok`, so a chosen colour stays as close to itself as it can. */
function nudge(c: string, to: string, ok: (c: string) => boolean): string {
  for (let t = 0; t <= 1; t += 0.05) {
    const v = mix(c, to, Math.min(1, t));
    if (ok(v)) return v;
  }
  return to;
}

export interface Accent {
  readonly a: string;
  readonly s: string;
  readonly l: string;
  readonly d: string;
}

/**
 * Button and tag colours from a main colour. The fill is lightened until dark button text reads
 * on it, and the strong shade darkened until it reads on a light page, whatever colour you pick.
 */
export function accentFrom(main: string): Accent {
  const a = nudge(mix(main, '#ffffff', 0.3), '#ffffff', (v) => contrast(v, ON_ACCENT) >= 6);
  const s = nudge(main, '#ffffff', (v) => contrast(v, ON_ACCENT) >= 3.5);
  const d = nudge(mix(main, '#140a18', 0.4), '#140a18', (v) => contrast(v, LIGHT_PAGE) >= 7);
  return { a, s, l: mix(a, '#ffffff', 0.6), d };
}

/** The character's main colour in a design (the fish's body, the turtle's shell). */
export function mainColour(kind: Kind, d: AvatarDesign | null | undefined): string {
  return colourOf(designFor(kind, d), AVATAR_PARTS[kind][0]!);
}
