// The static beach, built once per size, season, weather and lit state: grass plateau with the
// restaurant, a cliff with stairs, the sand, the rock-ringed tidepool and the ocean.

import {
  bucketSpr,
  bushSpr,
  castleSpr,
  driftSpr,
  fenceSpr,
  KIND_COLOUR,
  lanternSpr,
  restaurantSpr,
  rockSpr,
  shellSprs,
  signSpr,
  spadeSpr,
  stairsSpr,
  starSpr,
  towelSpr,
  treeSpr,
  umbrellaSpr,
  type Season,
} from './sprites.ts';
import type { Weather } from './time.ts';
import { canvas, ctx2d, ell, hs, mix, rgb } from './util.ts';

type Pt = readonly [number, number];

export interface Layout {
  readonly tall: boolean;
  /** Top of the cliff (bottom of the grass). */
  readonly ct: number;
  /** Where the ocean starts. */
  readonly sea: number;
  /** Tidepool centre and radii. */
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  /** The turtle's walking line and its ends. */
  readonly tY: number;
  readonly tx0: number;
  readonly tx1: number;
  /** Where the fish's ball may roll. */
  readonly bx0: number;
  readonly bx1: number;
  readonly stairs: number;
  readonly trees: readonly Pt[];
  readonly bushes: readonly Pt[];
  readonly restaurant: Pt;
  readonly sign: Pt;
  readonly brolly: Pt;
  readonly towels: Pt;
  readonly lantern: Pt;
  readonly castle: Pt;
  readonly drift: Pt;
  readonly shells: Pt;
  readonly rocks: readonly (readonly [number, number, number])[];
}

export const BALL_R = 12;

/** A wide layout for desktop windows, a tall one for phones. Sizes are in art pixels. */
export function layoutFor(W: number, H: number): Layout {
  const r = Math.round;
  if (H > W * 1.2) {
    return {
      tall: true,
      ct: r(H * 0.23),
      sea: r(H * 0.86),
      cx: r(W / 2),
      cy: r(H * 0.63),
      rx: r(W * 0.37),
      ry: r(H * 0.058),
      tY: r(H * 0.53),
      tx0: r(W * 0.38),
      tx1: r(W * 0.55),
      bx0: BALL_R + 3,
      bx1: W - BALL_R - 3,
      stairs: r(W * 0.12),
      trees: [[r(W * 0.1), r(H * 0.2)]],
      bushes: [[r(W * 0.32), r(H * 0.21)]],
      restaurant: [r(W * 0.66), r(H * 0.18)],
      sign: [r(W * 0.3), r(H * 0.19)],
      brolly: [r(W * 0.8), r(H * 0.43)],
      towels: [r(W * 0.72), r(H * 0.53)],
      lantern: [r(W * 0.95), r(H * 0.47)],
      castle: [r(W * 0.2), r(H * 0.445)],
      drift: [r(W * 0.3), r(H * 0.82)],
      shells: [r(W * 0.8), r(H * 0.77)],
      rocks: [[r(W * 0.06), r(H * 0.8), 4]],
    };
  }
  return {
    tall: false,
    ct: r(H * 0.26),
    sea: r(H * 0.82),
    cx: r(W * 0.47),
    cy: r(H * 0.635),
    rx: r(W * 0.2),
    ry: r(H * 0.095),
    tY: r(H * 0.485),
    tx0: r(W * 0.32),
    tx1: r(W * 0.64),
    bx0: r(W * 0.32) - 30,
    bx1: r(W * 0.64) + 14,
    stairs: r(W * 0.3),
    trees: [
      [r(W * 0.05), r(H * 0.22)],
      [r(W * 0.43), r(H * 0.21)],
    ],
    bushes: [
      [r(W * 0.18), r(H * 0.23)],
      [r(W * 0.92), r(H * 0.22)],
      [r(W * 0.53), r(H * 0.23)],
    ],
    restaurant: [r(W * 0.74), r(H * 0.2)],
    sign: [r(W * 0.6), r(H * 0.21)],
    brolly: [r(W * 0.14), r(H * 0.53)],
    towels: [r(W * 0.11), r(H * 0.65)],
    lantern: [r(W * 0.24), r(H * 0.6)],
    castle: [r(W * 0.82), r(H * 0.62)],
    drift: [r(W * 0.68), r(H * 0.77)],
    shells: [r(W * 0.91), r(H * 0.72)],
    rocks: [
      [r(W * 0.03), r(H * 0.74), 5],
      [r(W * 0.97), r(H * 0.66), 4],
      [r(W * 0.7), r(H * 0.66), 3],
    ],
  };
}

export interface Palette {
  readonly G: readonly string[];
  readonly S: readonly string[];
  readonly wet: boolean;
  readonly water: readonly string[];
  readonly pool: readonly string[];
  readonly snow: boolean;
  readonly season: Season;
}

const GRASS: Record<Season, string[]> = {
  spring: ['#3f8a3a', '#5cae44', '#80c856', '#b0e078'],
  summer: ['#357a34', '#4c9a3c', '#6cb84a', '#9cd462'],
  autumn: ['#7a5a28', '#a87a34', '#c89a46', '#e6be6a'],
  winter: ['#a8b8cc', '#ccd8e6', '#e8eef6', '#ffffff'],
};

export function paletteFor(season: Season, weather: Weather): Palette {
  let S = ['#d4a464', '#e8c084', '#f4d69e', '#fff0c8'];
  if (season === 'winter') S = S.map((c) => mix(c, '#e8eef6', 0.4));
  const wet = weather === 'rain' || weather === 'rainbow';
  if (wet) S = S.map((c) => mix(c, '#9a7450', 0.22));
  const water =
    season === 'winter'
      ? ['#2a5e9a', '#3676b4', '#4c92c8', '#86c0e0']
      : ['#2e72bc', '#3b8ed4', '#56acdf', '#8ed4f0'];
  return {
    G: GRASS[season],
    S,
    wet,
    water,
    pool: ['#2c7aa8', '#3a96c4', '#56b4d8', '#86d6e8'],
    snow: season === 'winter',
    season,
  };
}

export interface Light {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly c: string;
  readonly flicker?: boolean;
}

export interface World {
  readonly canvas: HTMLCanvasElement;
  /** Flattened [x, y, x, y, …] of every open-water pixel in the tidepool. */
  readonly poolPix: readonly number[];
  readonly seaY: (x: number) => number;
  readonly lights: readonly Light[];
  /** Window panes and lamp glass that glow after dark: [x, y, w, h, colour]. */
  readonly emissive: readonly (readonly [number, number, number, number, string])[];
  readonly signAt: Pt;
  readonly flag: Pt;
}

const CLIFF = ['#4a2e22', '#6e4630', '#8e6040', '#ae8058'];
const CH = 12;

export function buildWorld(
  W: number,
  H: number,
  L: Layout,
  C: Palette,
  lit: boolean,
  shells: number,
): World {
  const cv = canvas(W, H);
  const g = ctx2d(cv);
  const img = g.createImageData(W, H);
  const D = img.data;
  const put = (x: number, y: number, c: string) => {
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    const [r, gg, b] = rgb(c);
    D[i] = r;
    D[i + 1] = gg;
    D[i + 2] = b;
    D[i + 3] = 255;
  };
  const G = C.G;
  const Sd = C.S;
  const gB = (x: number) =>
    L.ct + Math.round(Math.sin(x * 0.09) * 1.4 + Math.sin(x * 0.23 + 1) * 0.8);
  const seaY = (x: number) => L.sea + Math.round(Math.sin(x * 0.045 + 2) * 1.6);
  const inPool = (x: number, y: number) => {
    const nx = (x + 0.5 - L.cx) / L.rx;
    const ny = (y + 0.5 - L.cy) / L.ry;
    const r = Math.sqrt(nx * nx + ny * ny) / (1 + 0.06 * Math.sin(Math.atan2(ny, nx) * 3 + 1));
    return r <= 1 ? r : 0;
  };
  const poolPix: number[] = [];

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const gb = gB(x);
      const s = seaY(x);
      let c: string;
      if (y < gb) {
        c = G[1]!;
        if (y >= gb - 1 || (y === gb - 2 && x % 6 < 3)) c = G[0]!;
      } else if (y < gb + CH) {
        const r = y - gb;
        if (r === 0 && x % 6 < 3) c = G[0]!;
        else c = r < 2 ? CLIFF[3]! : r < 5 ? CLIFF[2]! : r < 9 ? CLIFF[1]! : CLIFF[0]!;
        if (r === 5 && hs(x * 0.3) > 0.3) c = CLIFF[1]!;
        if (hs(x * 1.7) > 0.9 && r > 2 && r < 10) c = CLIFF[0]!;
        if (C.snow && r === 0) c = '#ffffff';
      } else if (y < s) {
        const r = y - gb - CH;
        c = Sd[2]!;
        const n = hs(x * 7.31 + y * 13.17);
        if (n > 0.965) c = Sd[1]!;
        else if (n < 0.02) c = Sd[3]!;
        if ((y + Math.round(Math.sin(x * 0.08) * 2)) % 9 === 0 && hs(x * 0.5 + y) > 0.45)
          c = Sd[1]!;
        if (r < 2) c = Sd[0]!;
        else if (r < 3) c = Sd[1]!;
        if (y >= s - 6) c = mix(Sd[1]!, '#a07c54', y >= s - 3 ? 0.45 : 0.25);
        const p = inPool(x, y);
        if (p) {
          poolPix.push(x, y);
          c = p > 0.84 ? C.pool[3]! : p > 0.55 ? C.pool[2]! : C.pool[1]!;
          if (p > 0.84 && hs(x * 5 + y * 3) > 0.85) c = mix(C.pool[3]!, Sd[2]!, 0.4);
          if (inPool(x, y - 3) === 0) c = C.pool[0]!;
        }
      } else {
        const d = y - s;
        c = d < 4 ? C.water[2]! : d < 16 ? C.water[1]! : C.water[0]!;
        if (d > 6 && (y + Math.round(Math.sin(x * 0.06) * 2)) % 11 === 0) c = C.water[0]!;
      }
      put(x, y, c);
    }

  // Grass texture: blade tufts, highlights, and seasonal flowers or leaves.
  for (let ty = 0; ty < L.ct; ty += 8)
    for (let tx = 0; tx < W; tx += 8) {
      const h = hs(tx * 7.1 + ty * 13.3);
      const x = tx + Math.floor(h * 6);
      const y = ty + Math.floor(hs(h * 99) * 6);
      if (y >= gB(x) - 3) continue;
      put(x, y, G[2]!);
      put(x + 2, y - 1, G[2]!);
      put(x + 4, y, G[2]!);
      put(x + 1, y + 1, G[0]!);
      put(x + 3, y + 1, G[0]!);
      if (h > 0.7) {
        put(x + 5, y + 3, G[3]!);
        put(x + 6, y + 3, G[2]!);
      }
      if (C.season === 'spring' && h < 0.22) {
        const fc = h < 0.1 ? '#ffb4d0' : '#fff2a0';
        put(x + 3, y + 3, fc);
        put(x + 2, y + 4, fc);
        put(x + 4, y + 4, fc);
        put(x + 3, y + 5, fc);
        put(x + 3, y + 4, '#ffffff');
      }
      if (C.season === 'summer' && h < 0.1) {
        put(x + 3, y + 4, '#ffffff');
        put(x + 3, y + 3, '#ffe060');
      }
      if (C.season === 'autumn' && h < 0.3) {
        put(x + 2, y + 4, '#d8602a');
        put(x + 3, y + 4, '#e88a34');
        put(x + 3, y + 5, '#c04a24');
      }
    }
  const sandTop = L.ct + CH;
  if (C.season === 'autumn')
    for (let i = 0; i < 30; i++) {
      const x = Math.floor(hs(i * 3.7) * W);
      const y = sandTop + 4 + Math.floor(hs(i * 5.1) * (L.sea - sandTop - 10));
      if (!inPool(x, y)) {
        put(x, y, '#d8602a');
        put(x + 1, y, '#e88a34');
      }
    }
  if (C.snow)
    for (let i = 0; i < 16; i++) {
      const px = Math.floor(hs(i * 4.1) * W);
      const py = sandTop + 6 + Math.floor(hs(i * 7.7) * (L.sea - sandTop - 14));
      ell(px, py, 4 + Math.floor(hs(i) * 8), 2 + Math.floor(hs(i + 3) * 2), (x, y, _nx, ny) => {
        if (!inPool(x, y)) put(x, y, ny < -0.3 ? '#ffffff' : '#e6edf6');
      });
    }
  if (C.wet)
    for (let i = 0; i < 5; i++) {
      const px = Math.floor(hs(i * 9.3) * W);
      const py = sandTop + 8 + Math.floor(hs(i * 3.3) * (L.sea - sandTop - 16));
      ell(px, py, 5 + Math.floor(hs(i) * 6), 2, (x, y, _nx, ny) => {
        if (!inPool(x, y)) put(x, y, ny < 0 ? '#8ec8e8' : '#6aa8d0');
      });
    }
  g.putImageData(img, 0, 0);

  // Objects, back to front, each with a soft shadow on the ground.
  const shadow = (cx: number, cy: number, rx: number, ry: number, a = 0.28) => {
    g.fillStyle = '#4a2e3a';
    g.globalAlpha = a;
    ell(cx, cy, rx, ry, (x, y) => g.fillRect(x, y, 1, 1));
    g.globalAlpha = 1;
  };
  interface Obj {
    cv: HTMLCanvasElement;
    x: number;
    y: number;
    by: number;
    cx: number;
    sh: Pt | null;
  }
  const objs: Obj[] = [];
  const add = (o: HTMLCanvasElement, x: number, y: number, sh: Pt | null = null) =>
    objs.push({
      cv: o,
      x: Math.round(x - o.width / 2),
      y: Math.round(y - o.height),
      by: y,
      cx: x,
      sh,
    });

  for (let i = 0, a = -Math.PI; a < Math.PI; i++) {
    const front = (Math.sin(a) + 1) / 2;
    const r = Math.round(2.5 + hs(i * 5) * 2 + front * 2);
    const k = 1.04 + hs(i) * 0.04;
    const x = L.cx + Math.cos(a) * L.rx * k;
    const y = L.cy + Math.sin(a) * L.ry * k + r * 0.5;
    objs.push({
      cv: rockSpr(r, i, hs(i * 11) > 0.55, C.snow),
      x: Math.round(x - r - 1.5),
      y: Math.round(y - r * 1.1),
      by: y,
      cx: x,
      sh: null,
    });
    a += (r * 1.5) / (((L.rx + L.ry) / 2) * 1.1);
  }
  L.rocks.forEach(([x, y, r], i) => add(rockSpr(r, i + 40, i % 2 === 0, C.snow), x, y, [r, 2]));
  add(fenceSpr(L.stairs - 14, C.snow), (L.stairs - 12) / 2, L.ct + 1);
  add(fenceSpr(W - L.stairs - 12, C.snow), (L.stairs + 10 + W) / 2, L.ct + 1);
  add(stairsSpr(CH + 2), L.stairs, L.ct + CH + 1);
  for (const [x, y] of L.trees) add(treeSpr(C.season), x, y, [13, 3]);
  for (const [x, y] of L.bushes) add(bushSpr(C.season), x, y, [8, 2]);
  add(restaurantSpr(lit), L.restaurant[0], L.restaurant[1], [28, 3]);
  add(signSpr(), L.sign[0], L.sign[1], [4, 1]);
  add(umbrellaSpr(), L.brolly[0], L.brolly[1]);
  shadow(L.brolly[0] + 5, L.brolly[1] - 3, 16, 7, 0.24);
  add(towelSpr(KIND_COLOUR.fish, ['#fff0e8', '#fff6f0', '#ffffff']), L.towels[0], L.towels[1]);
  add(
    towelSpr(KIND_COLOUR.turtle, ['#fff4dc', '#fffaf0', '#ffffff']),
    L.towels[0] + 16,
    L.towels[1] + 2,
  );
  add(lanternSpr(lit), L.lantern[0], L.lantern[1], [4, 1]);
  add(castleSpr(C.snow), L.castle[0], L.castle[1], [19, 3]);
  add(bucketSpr(), L.castle[0] + 24, L.castle[1], [5, 1]);
  add(spadeSpr(), L.castle[0] + 33, L.castle[1] - 1, [2, 1]);
  add(driftSpr(), L.drift[0], L.drift[1], [10, 1]);
  const star = starSpr();
  add(star, L.cx + L.rx * 0.25, L.cy + L.ry * 0.55);
  add(star, L.cx - L.rx * 0.55, L.cy + L.ry * 0.2);
  const shellArt = shellSprs();
  for (let i = 0; i < shells; i++) {
    const a = i * 2.39996;
    const r = 2.2 * Math.sqrt(i + 0.6);
    const s = shellArt[i % 3];
    if (s)
      add(
        s,
        Math.round(L.shells[0] + Math.cos(a) * r * 1.5),
        Math.round(L.shells[1] + Math.sin(a) * r * 0.75),
      );
  }
  objs.sort((a, b) => a.by - b.by);
  for (const o of objs) {
    if (o.sh) shadow(o.cx + 2, o.by - 1, o.sh[0], o.sh[1]);
    g.drawImage(o.cv, o.x, o.y);
  }

  const mx = Math.round(L.restaurant[0] - 29);
  const my = Math.round(L.restaurant[1] - 44);
  const pane = '#ffe590';
  const low = '#ffd060';
  return {
    canvas: cv,
    poolPix,
    seaY,
    lights: [
      { x: L.lantern[0], y: L.lantern[1] - 6, r: 30, c: '#ffb050', flicker: true },
      { x: mx + 12, y: my + 28, r: 14, c: '#ffc860' },
      { x: mx + 45, y: my + 28, r: 14, c: '#ffc860' },
      { x: mx + 29, y: my + 32, r: 12, c: '#ffc860' },
      { x: L.sign[0], y: L.sign[1] - 29, r: 16, c: '#ff7040' },
    ],
    emissive: [
      [mx + 8, my + 24, 4, 3, pane],
      [mx + 13, my + 24, 4, 3, pane],
      [mx + 8, my + 28, 4, 4, low],
      [mx + 13, my + 28, 4, 4, low],
      [mx + 41, my + 24, 4, 3, pane],
      [mx + 46, my + 24, 4, 3, pane],
      [mx + 41, my + 28, 4, 4, low],
      [mx + 46, my + 28, 4, 4, low],
      [mx + 25, my + 27, 3, 12, low],
      [mx + 30, my + 27, 3, 12, low],
      [Math.round(L.lantern[0] - 2), Math.round(L.lantern[1] - 9), 4, 7, '#fff0a0'],
    ],
    signAt: [Math.round(L.sign[0] - 8), Math.round(L.sign[1] - 36)],
    flag: [Math.round(L.castle[0]), Math.round(L.castle[1] - 33)],
  };
}
