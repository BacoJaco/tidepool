// Accessory pixel art and where it sits on each character. Drawn on top of the character sprite,
// mirrored with it, so the sprites themselves stay untouched.
import type { AccessoryId } from '@tidepool/core';
import type { Kind } from './sprites.ts';

const PAL: Record<string, string> = {
  P: '#ff9ec4', // petal
  Y: '#ffd75e', // gold
  O: '#d99a2b', // gold shade
  R: '#ff5f8f', // ribbon
  r: '#c93d6b', // ribbon shade
  S: '#f3dfa8', // straw
  s: '#c9ad6e', // straw shade
  B: '#c93d6b', // hat band (dark enough to read at night)
  K: '#4a3418', // hat outline
  G: '#7ad08a', // leaf
  W: '#ffffff',
};

/** Rows of art, bottom row resting on the anchor. '.' is empty. */
export const WEAR_ART: Record<AccessoryId, readonly string[]> = {
  flower: ['.P.', 'PYP', '.PG'],
  bow: ['RR.RR', 'RrWrR', 'RR.RR'],
  sunhat: ['..KKK..', '.KSSSK.', '.KBBBK.', 'KsSSSsK'],
  crown: ['Y.Y.Y', 'YYYYY', 'OYOYO'],
};

/** Rows an accessory sinks below the anchor: a hat's brim sits on the head, not above it. */
const SINK: Partial<Record<AccessoryId, number>> = { sunhat: 1 };

/**
 * Where the art's bottom-centre goes, in sprite pixels, for a frame. Follows each sprite's bob.
 * Null when there's nowhere to put it (a turtle tucked in its shell).
 */
export function anchor(kind: Kind, frame: number, tuck: boolean): [number, number] | null {
  const f = frame & 3;
  if (kind === 'turtle') {
    if (tuck) return null;
    const bob = f % 2 ? 0 : -1;
    return [22, 2 + bob];
  }
  const bob = f === 1 || f === 2 ? -1 : 0;
  return [15, 2 + bob];
}

/** Draw `id` onto `g` for a sprite blitted at (x0, y0), `w` wide, maybe facing left. */
export function drawWear(
  g: CanvasRenderingContext2D,
  id: AccessoryId,
  kind: Kind,
  frame: number,
  tuck: boolean,
  x0: number,
  y0: number,
  w: number,
  left: boolean,
): void {
  const at = anchor(kind, frame, tuck);
  const art = WEAR_ART[id];
  if (!at) return;
  const aw = art[0]!.length;
  const [ax, ay] = at;
  art.forEach((row, ry) => {
    for (let rx = 0; rx < aw; rx++) {
      const c = PAL[row[rx]!];
      if (!c) continue;
      // Position in sprite space, then mirror the whole thing when the sprite is flipped.
      const sx = ax - (aw >> 1) + rx;
      const sy = ay + (SINK[id] ?? 0) - (art.length - 1) + ry;
      g.fillStyle = c;
      g.fillRect(x0 + (left ? w - 1 - sx : sx), y0 + sy, 1, 1);
    }
  });
}
