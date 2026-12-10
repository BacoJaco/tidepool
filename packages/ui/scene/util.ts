// Small pixel-art helpers shared by the scene modules. Everything is drawn in "art pixels" on a
// small canvas that the component scales up by a whole number, so edges always land on the grid.

/** Deterministic pseudo-random number in [0, 1) for a seed. */
export const hs = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));

type Rgb = readonly [number, number, number];
const RGB = new Map<string, Rgb>();
export function rgb(c: string): Rgb {
  let v = RGB.get(c);
  if (!v) {
    v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as unknown as Rgb;
    RGB.set(c, v);
  }
  return v;
}

const MIX = new Map<string, string>();
/** Blend two #rrggbb colours; t = 0 gives a, t = 1 gives b. */
export function mix(a: string, b: string, t: number): string {
  const k = a + b + t;
  const hit = MIX.get(k);
  if (hit) return hit;
  const A = rgb(a);
  const B = rgb(b);
  const out =
    '#' +
    A.map((v, i) =>
      Math.max(0, Math.min(255, Math.round(v + ((B[i] ?? v) - v) * t)))
        .toString(16)
        .padStart(2, '0'),
    ).join('');
  MIX.set(k, out);
  return out;
}

/** Visit every whole pixel inside an ellipse, with normalised offsets from its centre. */
export function ell(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fn: (x: number, y: number, nx: number, ny: number) => void,
): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const nx = (x + 0.5 - cx) / rx;
      const ny = (y + 0.5 - cy) / ry;
      if (nx * nx + ny * ny <= 1) fn(x, y, nx, ny);
    }
}

/** Four flat tones from dark to light, picked with hard thresholds (no dithering). */
export const t4 = (r: readonly string[], v: number): string =>
  (v > 0.78 ? r[3] : v > 0.52 ? r[2] : v > 0.26 ? r[1] : r[0]) ?? '#ff00ff';

/** Simple key light from the upper left for a surface normal (nx, ny). */
export const lit = (nx: number, ny: number): number => 0.56 - nx * 0.32 - ny * 0.44;

export function ctx2d(cv: HTMLCanvasElement): CanvasRenderingContext2D {
  const g = cv.getContext('2d');
  if (!g) throw new Error('Canvas 2D is not available');
  g.imageSmoothingEnabled = false;
  return g;
}

export function canvas(w: number, h: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return cv;
}

/** `c = null` clears a pixel; `line = null` gives that pixel no outline. */
export type SetPx = (x: number, y: number, c: string | null, line?: string | null) => void;

/**
 * Paint a sprite into a pixel grid, then give every filled pixel's empty neighbours an outline in
 * that pixel's line colour (a dark tint of the part, the way hand-made sprites are outlined).
 */
export function spr(
  w: number,
  h: number,
  paint: (set: SetPx) => void,
  line = '#3a2630',
): HTMLCanvasElement {
  const col: (string | null)[] = new Array<string | null>(w * h).fill(null);
  const ln: (string | null)[] = new Array<string | null>(w * h).fill(null);
  const set: SetPx = (x, y, c, l) => {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    col[y * w + x] = c;
    ln[y * w + x] = l === undefined ? line : l;
  };
  paint(set);
  const cv = canvas(w, h);
  const g = ctx2d(cv);
  const near: readonly (readonly [number, number])[] = [
    [0, 1],
    [1, 0],
    [-1, 0],
    [0, -1],
  ];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let c = col[y * w + x] ?? null;
      if (!c) {
        for (const [dx, dy] of near) {
          const X = x + dx;
          const Y = y + dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const i = Y * w + X;
          const l = ln[i] ?? null;
          if (col[i] && l) {
            c = l;
            break;
          }
        }
        if (!c) continue;
      }
      g.fillStyle = c;
      g.fillRect(x, y, 1, 1);
    }
  return cv;
}
