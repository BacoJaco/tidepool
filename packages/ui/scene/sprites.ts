// Original pixel art, drawn in code: the fish, the turtle, and the props of the beach.
// Flat tones with hard edges and a dark coloured outline on every object.

import { colourOf, type AvatarDesign } from '@tidepool/core/avatar';
import { accentFrom, designFor, mainColour, paintShift, type Accent } from './avatar.ts';
import { canvas, ctx2d, ell, hs, lit, mix, spr, t4, type SetPx } from './util.ts';

export type Kind = 'fish' | 'turtle';
export type Expr = 'open' | 'blink' | 'happy' | 'shock' | 'sleep' | 'dizzy';
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

const DK = '#2a1a24';
const WH = '#ffffff';

/** Each character's colour, also used for their towel and the castle flag. */
export const KIND_COLOUR: Record<Kind, string> = { fish: '#e0709a', turtle: '#6c54c8' };
export const KIND_ACCENT: Record<Kind, { a: string; s: string; l: string; d: string }> = {
  fish: { a: '#f6a5c0', s: '#e57ca2', l: '#ffdbe7', d: '#8c3a5a' },
  turtle: { a: '#a98bff', s: '#8a66ff', l: '#e1d7ff', d: '#3f2c8f' },
};

/** Button and tag colours for a character, following its main colour if you changed it. */
export function accentFor(kind: Kind, d?: AvatarDesign | null): Accent {
  const main = mainColour(kind, d);
  return main === KIND_COLOUR[kind] ? KIND_ACCENT[kind] : accentFrom(main);
}

const ramp4 = (c: string): string[] => [
  mix(c, '#2a1838', 0.36),
  c,
  mix(c, '#ffffff', 0.33),
  mix(c, '#ffffff', 0.66),
];
const lineOf = (c: string): string => mix(c, '#140a18', 0.62);

function face(set: SetPx, ex: number, ey: number, expr: Expr, iris: string): void {
  if (expr === 'blink' || expr === 'sleep') {
    set(ex, ey + 1, DK);
    set(ex + 1, ey + 1, DK);
    return;
  }
  if (expr === 'happy') {
    set(ex - 1, ey + 2, DK);
    set(ex, ey + 1, DK);
    set(ex + 1, ey + 1, DK);
    set(ex + 2, ey + 2, DK);
    return;
  }
  if (expr === 'dizzy') {
    for (const [x, y] of [
      [-1, 0],
      [1, 0],
      [0, 1],
      [-1, 2],
      [1, 2],
    ] as const)
      set(ex + x, ey + y, DK);
    return;
  }
  if (expr === 'shock') {
    for (let y = 0; y < 3; y++) for (let x = -1; x < 2; x++) set(ex + x, ey + y, WH);
    set(ex, ey + 1, DK);
    return;
  }
  set(ex, ey, WH);
  set(ex + 1, ey, DK);
  set(ex, ey + 1, DK);
  set(ex + 1, ey + 1, DK);
  set(ex, ey + 2, iris);
  set(ex + 1, ey + 2, DK);
}

/** A round pink fish with a fan tail; frames 0–3 wag the tail and bob. 21×15. */
function paintFish(f: number, expr: Expr, body: string): HTMLCanvasElement {
  const F = ramp4(body);
  const belly = mix(body, '#ffffff', 0.84);
  const belly2 = mix(body, '#ffffff', 0.62);
  return spr(
    21,
    15,
    (set) => {
      const bob = f === 1 || f === 2 ? -1 : 0;
      const wag = [0, 1, 0, -1][f] ?? 0;
      const cy = 7.5 + bob;
      const Y = Math.floor(cy);
      for (let x = 1; x <= 5; x++) {
        const k = 5 - x;
        const half = 1.2 + k * 0.62;
        const off = wag * k * 0.3;
        for (let y = 0; y < 15; y++) {
          const dy = y + 0.5 - cy - off;
          if (Math.abs(dy) > half || (k >= 3 && Math.abs(dy) < 0.8)) continue;
          set(x, y, dy < -0.3 ? F[2]! : F[1]!);
        }
      }
      for (const [x, y] of [
        [10, 1],
        [11, 1],
        [9, 2],
        [10, 2],
        [11, 2],
        [12, 2],
      ] as const)
        set(x, y + bob, y < 2 ? F[2]! : F[1]!);
      ell(11.6, cy, 6.7, 5.4, (x, y, nx, ny) =>
        set(x, y, ny > 0.48 - nx * 0.15 ? (ny > 0.78 ? belly2 : belly) : t4(F, lit(nx, ny))),
      );
      const fin =
        f % 2
          ? [
              [9, Y + 1],
              [10, Y + 1],
              [9, Y + 2],
            ]
          : [
              [8, Y + 1],
              [9, Y + 1],
              [10, Y + 1],
            ];
      for (const [x, y] of fin) set(x!, y!, F[0]!);
      face(set, 14, Y - 2, expr, '#7a3a8a');
      set(13, Y + 1, '#ff6f9a');
      set(14, Y + 1, '#ff6f9a');
      if (expr === 'happy') {
        set(16, Y + 1, DK);
        set(17, Y + 1, DK);
        set(17, Y, DK);
      } else if (expr === 'shock') {
        set(17, Y, DK);
        set(17, Y + 1, DK);
      } else set(17, Y, DK);
    },
    lineOf(body),
  );
}

const RIM = ['#b89868', '#e2c896', '#f6e4b8'] as const;
const LIFTS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 0],
  [0, 1],
  [0, 0],
];

/** A purple-shelled turtle with a big green head; frames 0–3 waddle. 28×20. */
function paintTurtle(
  f: number,
  expr: Expr,
  tuck: boolean,
  shell: string,
  skin: string,
): HTMLCanvasElement {
  const SH = ramp4(shell);
  const SK = ramp4(skin);
  const SL = lineOf(skin);
  const CL = lineOf(shell);
  return spr(
    28,
    20,
    (set) => {
      const step = tuck ? 1 : f;
      const bob = step % 2 ? 0 : -1;
      const cy = 11 + bob;
      const lift = LIFTS[step] ?? ([0, 0] as const);
      if (!tuck) {
        const leg = (x0: number, up: number) => {
          for (let y = 0; y < 4 - up; y++)
            for (let x = 0; x < 3; x++)
              set(x0 + x, 13 + y, y >= 3 - up ? SK[0]! : x === 0 ? SK[2]! : SK[1]!, SL);
        };
        leg(5, lift[0]);
        leg(15, lift[1]);
        set(2, cy, SK[1]!, SL);
        set(1, cy + 1, SK[1]!, SL);
      }
      for (let x = 3; x <= 20; x++) set(x, cy + 1, RIM[2], '#6a4a2a');
      for (let x = 4; x <= 19; x++) set(x, cy + 2, RIM[0], '#6a4a2a');
      const seeds = [
        [11.5, cy - 4],
        [6.5, cy - 1.5],
        [16.5, cy - 1.5],
      ] as const;
      ell(11.5, cy + 0.5, 8.6, 7.4, (x, y, nx, ny) => {
        if (y > cy) return;
        let d1 = 1e9;
        let d2 = 1e9;
        for (const [sx, sy] of seeds) {
          const d = Math.hypot(x + 0.5 - sx, (y + 0.5 - sy) * 1.3);
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) d2 = d;
        }
        set(x, y, d2 - d1 < 1 ? SH[0]! : t4(SH, lit(nx, ny) + 0.06), CL);
      });
      set(9, cy - 6, SH[3]!);
      set(10, cy - 6, SH[3]!);
      set(8, cy - 5, SH[3]!);
      if (tuck) {
        set(19, cy - 1, DK, CL);
        set(20, cy - 1, WH, CL);
        set(19, cy, DK);
        set(20, cy, DK);
        return;
      }
      for (let y = cy - 2; y <= cy; y++) for (let x = 18; x <= 20; x++) set(x, y, SK[1]!, SL);
      ell(22, cy - 3.5, 4.2, 3.9, (x, y, nx, ny) => set(x, y, t4(SK, lit(nx, ny)), SL));
      face(set, 22, cy - 6, expr, '#2f6f9e');
      set(21, cy - 2, '#ff8aae');
      if (expr === 'happy') {
        set(24, cy - 2, DK);
        set(25, cy - 2, DK);
        set(25, cy - 3, DK);
      } else if (expr === 'shock') {
        set(25, cy - 3, DK);
        set(25, cy - 2, DK);
      } else set(25, cy - 3, DK);
    },
    CL,
  );
}

const SPRITES = new Map<string, HTMLCanvasElement>();
const KEYS = new WeakMap<AvatarDesign, string>();
const keyOf = (d: AvatarDesign | null): string => {
  if (!d) return '';
  let k = KEYS.get(d);
  if (k === undefined) KEYS.set(d, (k = JSON.stringify([d.colours, d.paint])));
  return k;
};

/** The character without paint, in its own or your colours. */
function base(kind: Kind, f: number, expr: Expr, tuck: boolean, d: AvatarDesign | null) {
  return kind === 'fish'
    ? paintFish(f, expr, colourOf(d, 'body'))
    : paintTurtle(f, expr, tuck, colourOf(d, 'shell'), colourOf(d, 'skin'));
}

/** Painted pixels go on top, moved with the frame's bob, and only where the body is. */
function withPaint(cv: HTMLCanvasElement, kind: Kind, f: number, tuck: boolean, d: AvatarDesign) {
  const out = canvas(cv.width, cv.height);
  const g = ctx2d(out);
  g.drawImage(cv, 0, 0);
  const alpha = ctx2d(cv).getImageData(0, 0, cv.width, cv.height).data;
  const dy = paintShift(kind, f, tuck);
  for (const [k, c] of Object.entries(d.paint)) {
    const [px, py] = k.split(',').map(Number) as [number, number];
    const y = py + dy;
    if (px >= cv.width || y < 0 || y >= cv.height || !alpha[(y * cv.width + px) * 4 + 3]) continue;
    g.fillStyle = c;
    g.fillRect(px, y, 1, 1);
  }
  return out;
}

export function sprite(
  kind: Kind,
  frame: number,
  expr: Expr,
  tuck = false,
  design?: AvatarDesign | null,
): HTMLCanvasElement {
  const d = designFor(kind, design);
  const f = frame & 3;
  const key = `${kind}${f}${expr}${tuck}${keyOf(d)}`;
  let cv = SPRITES.get(key);
  if (!cv) {
    // Editing makes a new design with every stroke; don't keep every one of them around.
    if (SPRITES.size > 600) SPRITES.clear();
    cv = base(kind, f, expr, tuck, d);
    if (d && Object.keys(d.paint).length) cv = withPaint(cv, kind, f, tuck, d);
    SPRITES.set(key, cv);
  }
  return cv;
}

const grid = (
  set: SetPx,
  rows: readonly string[],
  ox: number,
  oy: number,
  c: (x: number, y: number) => string,
) => rows.forEach((r, y) => [...r].forEach((ch, x) => ch === 'x' && set(x + ox, y + oy, c(x, y))));

let heartCv: HTMLCanvasElement | null = null;
export function heart(): HTMLCanvasElement {
  heartCv ??= spr(
    9,
    8,
    (set) =>
      grid(set, ['.xx.xx.', 'xxxxxxx', 'xxxxxxx', '.xxxxx.', '..xxx..', '...x...'], 1, 1, (x, y) =>
        x < 2 && y < 2 ? '#ffd0dc' : y > 2 ? '#d8406a' : '#ff6a92',
      ),
    '#6a1a34',
  );
  return heartCv;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

const ROCK = ['#5a586c', '#7c7a90', '#a29fb6', '#cfcce0'];
export function rockSpr(r: number, seed: number, moss: boolean, snow: boolean): HTMLCanvasElement {
  const w = Math.ceil(r * 2) + 3;
  const h = Math.ceil(r * 1.5) + 3;
  return spr(
    w,
    h,
    (set) =>
      ell(w / 2, h / 2, r, r * 0.72, (x, y, nx, ny) => {
        const top = ny < -0.15 + 0.22 * Math.sin(nx * 3 + seed);
        let c = top ? (nx < 0.15 ? ROCK[3]! : ROCK[2]!) : t4(ROCK, lit(nx, ny) - 0.18);
        if (top && moss) c = nx < 0 ? '#8ac85a' : '#5ea040';
        if (top && snow) c = nx < 0.3 ? WH : '#dde6f2';
        if (!top && hs(x * 3 + y * 7 + seed) > 0.85) c = ROCK[0]!;
        set(x, y, c);
      }),
    '#2e2c3c',
  );
}

export function umbrellaSpr(): HTMLCanvasElement {
  return spr(
    38,
    34,
    (set) => {
      for (let y = 13; y < 32; y++) {
        set(18, y, '#9a6a3c', '#3a2418');
        set(19, y, '#6a4628', '#3a2418');
      }
      ell(19, 13, 17, 10.5, (x, y, nx, ny) => {
        const a = Math.atan2(ny, nx);
        const seg = (((Math.floor((a + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8) as number;
        const R =
          seg % 2
            ? ['#c24a76', '#ea6c98', '#ff98ba', '#ffc6da']
            : ['#d6c4b4', '#efe2d2', '#fff4ea', '#ffffff'];
        let v = lit(nx, ny);
        if (nx * nx + ny * ny > 0.72 && ny > -0.1) v -= 0.28;
        set(x, y, t4(R, v));
      });
      set(19, 1, '#ffd860');
      set(19, 2, '#d8a030');
    },
    '#4a1e30',
  );
}

export function towelSpr(base: string, stripe: readonly string[]): HTMLCanvasElement {
  const a = [mix(base, '#2a1838', 0.12), mix(base, '#ffffff', 0.1), mix(base, '#ffffff', 0.36)];
  return spr(
    15,
    21,
    (set) => {
      for (let y = 1; y < 20; y++)
        for (let x = 1; x < 14; x++) {
          if (y === 1 || y === 19) {
            if (x % 2) set(x, y, stripe[1]!);
            continue;
          }
          const c = y % 6 === 3 || y % 6 === 4 ? stripe : a;
          set(x, y, (x === 1 ? c[2] : x === 13 ? c[0] : c[1])!);
        }
    },
    '#4a2a3a',
  );
}

const SAND = ['#b07c44', '#cf9e5e', '#e8bc7c', '#f8d8a0'];
export function castleSpr(snow: boolean): HTMLCanvasElement {
  return spr(
    40,
    36,
    (set) => {
      ell(20, 31, 18.5, 4, (x, y, nx, ny) => set(x, y, t4(SAND, 0.62 - ny * 0.4 - nx * 0.1)));
      const crenel = (x0: number, x1: number, yt: number) => {
        for (let x = x0; x < x1; x++)
          if ((x - x0) % 3 !== 2)
            for (let y = yt - 3; y < yt; y++)
              set(x, y, y === yt - 3 ? (snow ? WH : SAND[3]!) : SAND[2]!);
      };
      const tower = (x0: number, w: number, yt: number) => {
        for (let y = yt; y <= 31; y++)
          for (let x = x0; x < x0 + w; x++) {
            const k = (x - x0) / (w - 1);
            let c = k < 0.25 ? SAND[3]! : k < 0.7 ? SAND[2]! : SAND[1]!;
            if ((y - yt) % 6 === 5) c = SAND[1]!;
            set(x, y, c);
          }
        crenel(x0, x0 + w, yt);
        set(x0 + (w >> 1), yt + 5, DK);
        set(x0 + (w >> 1), yt + 6, DK);
      };
      tower(3, 9, 10);
      tower(28, 9, 10);
      for (let y = 16; y <= 31; y++)
        for (let x = 11; x < 29; x++) {
          let c = x < 13 ? SAND[3]! : x > 26 ? SAND[1]! : SAND[2]!;
          if ((y - 16) % 5 === 4) c = SAND[1]!;
          set(x, y, c);
        }
      crenel(11, 29, 16);
      for (let y = 6; y <= 20; y++)
        for (let x = 16; x < 24; x++) set(x, y, x < 18 ? SAND[3]! : x > 21 ? SAND[1]! : SAND[2]!);
      crenel(16, 24, 6);
      for (let y = 24; y <= 31; y++)
        for (let x = 18; x < 22; x++) {
          if (y === 24 && (x === 18 || x === 21)) continue;
          set(x, y, '#3a2420');
        }
      for (const [x, y] of [
        [19, 11],
        [20, 11],
        [19, 12],
        [20, 12],
      ] as const)
        set(x, y, DK);
      set(14, 21, '#ffb0c8');
      set(25, 27, '#fff4e8');
      set(6, 24, '#ffb0c8');
      set(33, 19, '#fff4e8');
    },
    '#5a3a1e',
  );
}

export const bucketSpr = (): HTMLCanvasElement =>
  spr(
    11,
    11,
    (set) => {
      for (let x = 2; x < 9; x++) set(x, 1, '#3a3a44', null);
      set(1, 2, '#3a3a44', null);
      set(9, 2, '#3a3a44', null);
      for (let y = 3; y < 10; y++) {
        const i = y > 6 ? 1 : 0;
        for (let x = 1 + i; x < 10 - i; x++)
          set(
            x,
            y,
            y === 3 ? '#9ae8f0' : x < 3 + i ? '#7ad4e0' : x > 7 - i ? '#2c8ea0' : '#46b4c6',
          );
      }
    },
    '#1a4a54',
  );

export const spadeSpr = (): HTMLCanvasElement =>
  spr(
    6,
    13,
    (set) => {
      for (let y = 1; y < 8; y++) set(2, y, '#ffcc3a');
      set(3, 1, '#ffcc3a');
      for (let y = 8; y < 12; y++)
        for (let x = 1; x < 5; x++) set(x, y, x < 3 ? '#d0d4dc' : '#8e94a0');
    },
    '#4a3a2a',
  );

export const lanternSpr = (on: boolean): HTMLCanvasElement =>
  spr(
    8,
    12,
    (set) => {
      set(3, 1, '#3a2e2a');
      set(4, 1, '#3a2e2a');
      for (let x = 1; x < 7; x++) {
        set(x, 2, '#5a4038');
        set(x, 10, '#5a4038');
      }
      for (let y = 3; y < 10; y++)
        for (let x = 1; x < 7; x++)
          set(
            x,
            y,
            x === 1 || x === 6
              ? '#5a4038'
              : on
                ? x < 4
                  ? '#fff2a8'
                  : '#ffd060'
                : x < 4
                  ? '#e0f0f0'
                  : '#b8d4dc',
          );
    },
    '#2a1a18',
  );

export const shellSprs = (): HTMLCanvasElement[] => [
  spr(
    6,
    5,
    (set) => {
      set(2, 1, '#fff4e8');
      set(3, 1, '#fff4e8');
      set(1, 2, '#ffd8c8');
      set(2, 2, '#fff4e8');
      set(3, 2, '#ffd8c8');
      set(4, 2, '#f0b8a8');
      set(2, 3, '#f0b8a8');
      set(3, 3, '#f0b8a8');
    },
    '#7a4a4a',
  ),
  spr(
    5,
    5,
    (set) => {
      set(1, 1, '#ffc8da');
      set(2, 1, '#ffe0ea');
      set(3, 1, '#ffc8da');
      set(1, 2, '#ffb0c8');
      set(2, 2, '#ffe0ea');
      set(3, 2, '#e890b0');
      set(2, 3, '#e890b0');
    },
    '#7a3a54',
  ),
  spr(
    5,
    5,
    (set) => {
      set(1, 1, '#e8dcff');
      set(2, 1, '#f8f0ff');
      set(1, 2, '#d0c0f8');
      set(2, 2, '#b8a4ec');
      set(3, 2, '#e8dcff');
      set(2, 3, '#b8a4ec');
      set(3, 3, '#d0c0f8');
    },
    '#4a3a7a',
  ),
];

export const starSpr = (): HTMLCanvasElement =>
  spr(
    9,
    9,
    (set) =>
      grid(
        set,
        ['....x....', '...xxx...', 'xxxxxxxxx', '.xxxxxxx.', '..xxxxx..', '.xx...xx.'],
        0,
        1,
        (x, y) => (y < 2 ? '#ffb070' : x > 4 ? '#e06a3a' : '#ff8a4a'),
      ),
    '#7a2a1a',
  );

export const driftSpr = (): HTMLCanvasElement =>
  spr(
    22,
    7,
    (set) => {
      for (let x = 1; x < 21; x++)
        for (let y = 2; y < 5; y++)
          set(x, y, y === 2 ? '#d8c0a0' : y === 3 ? '#b89a78' : '#8a6e54');
      set(1, 2, null, null);
      set(6, 1, '#b89a78');
      set(7, 1, '#b89a78');
      set(15, 3, '#6a5040');
      set(16, 3, '#6a5040');
    },
    '#4a3428',
  );

const LEAVES: Record<Exclude<Season, 'winter'>, string[]> = {
  spring: ['#2f7a3a', '#4a9e44', '#6cc052', '#a4dc72'],
  summer: ['#24603a', '#3a823e', '#55a448', '#86c85c'],
  autumn: ['#8a3a1e', '#c0582a', '#e08a34', '#f4b858'],
};

export function treeSpr(season: Season): HTMLCanvasElement {
  return spr(
    36,
    46,
    (set) => {
      const TR = ['#4a2e1e', '#6e4630', '#8e6040'];
      const TL = '#2a1a14';
      for (let y = 26; y < 44; y++)
        for (let x = 15; x < 21; x++) set(x, y, x < 17 ? TR[2]! : x > 19 ? TR[0]! : TR[1]!, TL);
      set(13, 43, TR[1]!, TL);
      set(14, 42, TR[1]!, TL);
      set(21, 42, TR[0]!, TL);
      set(22, 43, TR[0]!, TL);
      if (season === 'winter') {
        for (const [x0, y0, x1, y1] of [
          [17, 26, 9, 14],
          [19, 24, 27, 12],
          [18, 20, 12, 8],
          [18, 18, 25, 9],
        ] as const) {
          const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
          for (let i = 0; i <= n; i++) {
            const x = Math.round(x0 + ((x1 - x0) * i) / n);
            const y = Math.round(y0 + ((y1 - y0) * i) / n);
            set(x, y, TR[1]!, TL);
            set(x, y - 1, WH, null);
          }
        }
        return;
      }
      const L = LEAVES[season];
      const blobs = [
        [18, 15, 13, 11],
        [9, 20, 7.5, 6.5],
        [27, 20, 7.5, 6.5],
        [18, 7, 8.5, 6.5],
      ] as const;
      for (let y = 0; y < 34; y++)
        for (let x = 0; x < 36; x++) {
          const b = blobs.find(
            ([cx, cy, rx, ry]) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1,
          );
          if (!b) continue;
          const lny = (y + 0.5 - b[1]) / b[3];
          let v = lit((x + 0.5 - 18) / 16, (y + 0.5 - 15) / 14) + 0.1;
          if (lny > 0.6) v -= 0.25;
          if (hs(x * 7.3 + y * 13.1) > 0.78) v += 0.18;
          if (hs(x * 3.1 + y * 5.7) > 0.86) v -= 0.2;
          let c = t4(L, v);
          if (season === 'spring' && hs(x * 11 + y * 3) > 0.95) c = '#ffc4dc';
          set(x, y, c, '#1e3a24');
        }
    },
    '#2a1a14',
  );
}

export function bushSpr(season: Season): HTMLCanvasElement {
  const L =
    season === 'winter'
      ? ['#8a9ab0', '#b0bccc', '#d8e0ea', '#ffffff']
      : season === 'autumn'
        ? ['#7a3a1e', '#b0582a', '#d48a34', '#eeb858']
        : LEAVES[season];
  return spr(
    19,
    13,
    (set) => {
      for (const [cx, cy, rx, ry] of [
        [6, 7, 5, 4.5],
        [12, 7, 5.5, 5],
        [9, 4.5, 4.5, 3.5],
      ] as const)
        ell(cx, cy, rx, ry, (x, y) =>
          set(
            x,
            y,
            t4(
              L,
              lit((x + 0.5 - 9.5) / 8, (y + 0.5 - 6) / 5.5) + (hs(x * 5 + y * 9) > 0.8 ? 0.15 : 0),
            ),
          ),
        );
      if (season === 'spring' || season === 'summer')
        for (const [x, y] of [
          [5, 4],
          [11, 3],
          [13, 7],
          [7, 8],
        ] as const)
          set(x, y, season === 'spring' ? '#ffb4d0' : '#e8404a');
    },
    '#1e3a24',
  );
}

export function fenceSpr(len: number, snow: boolean): HTMLCanvasElement {
  const W = ['#6e4630', '#a07048', '#c89466'];
  return spr(
    len + 2,
    13,
    (set) => {
      for (let x = 1; x <= len; x++) {
        set(x, 4, W[2]!);
        set(x, 5, W[1]!);
        set(x, 8, W[2]!);
        set(x, 9, W[1]!);
      }
      for (let x = 1; x <= len - 2; x += 10)
        for (let y = 1; y < 12; y++)
          for (let i = 0; i < 3; i++)
            set(
              x + i,
              y,
              y === 1 ? (snow ? WH : W[2]!) : i === 0 ? W[2]! : i === 2 ? W[0]! : W[1]!,
            );
    },
    '#3a2418',
  );
}

export const stairsSpr = (h: number): HTMLCanvasElement =>
  spr(
    18,
    h + 2,
    (set) => {
      for (let y = 1; y <= h; y++)
        for (let x = 1; x < 17; x++) {
          const edge = x < 3 || x > 14;
          set(
            x,
            y,
            edge
              ? x < 3
                ? '#8a5a3a'
                : '#5a3a24'
              : y % 3 === 0
                ? '#7a5034'
                : y % 3 === 1
                  ? '#d4a46c'
                  : '#b8885a',
          );
        }
    },
    '#3a2418',
  );

/** The little roadside restaurant on the cliff. 58×44. */
export function restaurantSpr(lit: boolean): HTMLCanvasElement {
  const RD = ['#8a1e1e', '#b82a26', '#d8433a', '#f06a58'];
  const WL = ['#c8b090', '#e8d6b0', '#f6ead0'];
  const glass = lit ? ['#ffe08a', '#ffc860'] : ['#9ad0e6', '#6aa8cc'];
  return spr(
    58,
    44,
    (set) => {
      for (let y = 1; y <= 16; y++) {
        const ins = Math.max(0, 5 - y);
        for (let x = 1 + ins; x < 57 - ins; x++) {
          let c = y < 5 ? RD[1]! : RD[2]!;
          if (y >= 5 && (y - 5) % 3 === 2) c = RD[1]!;
          if (y >= 5 && (x + ((((y - 5) / 3) | 0) % 2) * 3) % 6 === 0) c = RD[1]!;
          if (y === 5) c = RD[3]!;
          set(x, y, c);
        }
      }
      for (let x = 1; x < 57; x++) set(x, 17, '#5a1414');
      for (let y = 18; y <= 42; y++)
        for (let x = 3; x < 55; x++) {
          let c = x < 6 ? WL[2]! : x > 51 ? WL[0]! : WL[1]!;
          if (y === 18) c = WL[0]!;
          if (y >= 39) c = y === 39 || (x + (y % 2) * 2) % 4 === 0 ? '#8a4a34' : '#b85a3a';
          set(x, y, c);
        }
      for (const [x0, y0] of [
        [7, 23],
        [40, 23],
      ] as const) {
        for (let y = 0; y < 10; y++)
          for (let x = 0; x < 11; x++) {
            const fr = x === 0 || x === 10 || y === 0 || y === 9 || x === 5 || y === 4;
            set(x0 + x, y0 + y, fr ? '#fff8ee' : y < 4 && x < 5 ? glass[0]! : glass[1]!);
          }
        for (let x = -1; x < 12; x++) set(x0 + x, y0 + 10, '#a89070');
      }
      for (let y = 26; y <= 38; y++)
        for (let x = 24; x < 34; x++) {
          const fr = x === 24 || x === 33 || y === 26 || x === 28 || x === 29;
          set(x, y, fr ? '#c8c8cc' : y < 30 ? glass[0]! : glass[1]!);
        }
      for (let x = 22; x < 36; x++)
        for (let y = 20; y < 24; y++)
          set(x, y, y === 23 ? '#8a1e1e' : (x >> 1) % 2 ? '#ffc72c' : '#d8433a');
    },
    '#3a1414',
  );
}

export const ARCHES = [
  '.xxx.xxx.',
  'x...x...x',
  'x...x...x',
  'x...x...x',
  'x...x...x',
  'x...x...x',
  'x...x...x',
];

export const signSpr = (): HTMLCanvasElement =>
  spr(
    17,
    36,
    (set) => {
      for (let y = 12; y < 35; y++) {
        set(7, y, '#9a9aa6', '#2a2a34');
        set(8, y, '#6a6a76', '#2a2a34');
      }
      for (let y = 1; y < 13; y++)
        for (let x = 1; x < 16; x++)
          set(x, y, y === 1 ? '#f05a44' : y === 12 ? '#8a1e1e' : '#d8302a');
      grid(set, ARCHES, 4, 3, (_x, y) => (y < 2 ? '#ffe060' : '#ffc72c'));
    },
    '#3a1010',
  );
