// How a hit or a kiss plays out on the beach. Pure timing and positions: given where both
// characters stand, an `Antic` says where each of them is at any moment. The engine draws it.

import type { Kind } from './sprites.ts';
import { clamp } from './util.ts';
import { BALL_R, type Layout } from './world.ts';

export type AnticKind = 'hit' | 'kiss';

/** Where a character is before it starts. `y` is the ground on sand and the middle in the pool. */
export interface Stand {
  readonly kind: Kind;
  /** In its water ball (fish only). */
  readonly ball: boolean;
  readonly x: number;
  readonly y: number;
  readonly left: boolean;
}

export type Mood = 'open' | 'shock' | 'happy' | 'sleep';

export interface Pose {
  readonly x: number;
  readonly y: number;
  readonly left: boolean;
  readonly ball: boolean;
  /** Art pixels above the ground. */
  readonly lift: number;
  /** Turtle legs move and fish tails wag faster. */
  readonly moving: boolean;
  readonly mood: Mood;
  /** The turtle hides in its shell. */
  readonly tuck: boolean;
  readonly blush: boolean;
}

export interface Antic {
  readonly kind: AnticKind;
  /** The bonk or the smooch. */
  readonly beat: number;
  /** Doing it again at once: at `rejoin`, jump back to `again` instead of going home. */
  readonly again: number;
  readonly rejoin: number;
  readonly end: number;
  /** Splashes at these moments: the fish leaves and re-enters the pool. */
  readonly splashes: readonly { readonly t: number; readonly x: number; readonly y: number }[];
  from(t: number): Pose;
  to(t: number): Pose;
}

type Key = readonly [t: number, v: number];

/** A value that moves between keyframes, easing in and out of each one. */
export function track(t: number, keys: readonly Key[], ease = true): number {
  const first = keys[0];
  if (!first) return 0;
  if (t <= first[0]) return first[1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i]!;
    const [t0, v0] = keys[i - 1]!;
    if (t < t1) {
      const k = (t - t0) / (t1 - t0);
      return v0 + (v1 - v0) * (ease ? k * k * (3 - 2 * k) : k);
    }
  }
  return keys[keys.length - 1]![1];
}

/** Rises and falls between t0 and t1, `h` high in the middle. */
const arc = (t: number, t0: number, t1: number, h: number): number =>
  t <= t0 || t >= t1 ? 0 : Math.sin(((t - t0) / (t1 - t0)) * Math.PI) * h;

const inPool = (s: Stand): boolean => s.kind === 'fish' && !s.ball;
/** Half a character's width where another one touches it. */
const reach = (s: Stand): number => (s.kind === 'turtle' ? 12 : s.ball ? BALL_R : 9);

const WALK = 26;
const RUN_UP = 26;

/** Where the turtle stands on the rocks and the fish comes up, on the turtle's side. */
export function poolEdge(
  L: Layout,
  walkerX: number,
): { sx: number; sy: number; px: number; py: number; left: boolean } {
  const left = walkerX > L.cx;
  const dir = left ? 1 : -1;
  const ex = L.cx + dir * L.rx * 0.66;
  const ey = L.cy - L.ry * 0.74;
  return { sx: ex + dir * 9, sy: ey + 4, px: ex - dir * 13, py: ey - 2, left };
}

export function planAntic(kind: AnticKind, from: Stand, to: Stand, L: Layout): Antic {
  if (kind === 'kiss') return kiss(from, to, L);
  if (from.kind === 'fish' && !inPool(to)) return ram(from, to, L);
  return headbutt(from, to, L);
}

const calm = { lift: 0, moving: false, mood: 'open', tuck: false, blush: false } as const;

/** The fish charges in its water ball, leaping out of the pool first if it was swimming. */
function ram(from: Stand, to: Stand, L: Layout): Antic {
  const swims = inPool(from);
  const ground = to.kind === 'turtle' ? to.y + 4 : to.y;
  const gap = reach(to) + BALL_R - 1;
  // Charge from the fish's own side, unless there's no room to run up there.
  const room = (dir: number) => (dir > 0 ? L.bx1 - to.x : to.x - L.bx0) - gap;
  let dir = from.x >= to.x ? 1 : -1;
  if (room(dir) < 14 && room(-dir) > room(dir)) dir = -dir;
  const hitX = to.x + dir * gap;
  const start = clamp(hitX + dir * RUN_UP, L.bx0, L.bx1);
  const left = dir > 0;

  const ready = swims ? 0.85 : 0.6;
  const beat = ready + 0.55;
  const rejoin = beat + 0.75;
  const home = rejoin + 0.35;
  const end = home + (swims ? 0.85 : 0.6);
  const pop = 0.22;
  // The ball's `y` is where it touches the sand; the swimming fish's is its middle.
  const poolY = from.y + BALL_R;
  const over = to.x - dir * 9;
  const shoved = clamp(over, Math.min(L.bx0, to.x), Math.max(L.bx1, to.x));
  return {
    kind: 'hit',
    beat,
    again: ready,
    rejoin,
    end,
    splashes: swims
      ? [
          { t: 0, x: from.x, y: from.y },
          { t: end - 0.05, x: from.x, y: from.y },
        ]
      : [],
    from(t) {
      const out = swims && (t < pop || t > end - pop);
      const charge = t > ready + 0.25 && t < beat;
      const k = charge ? ((t - ready - 0.25) / (beat - ready - 0.25)) ** 2 : 0;
      const x = charge
        ? start + dir * 4 + (hitX - start - dir * 4) * k
        : track(t, [
            [0, from.x],
            [ready, start],
            [ready + 0.25, start + dir * 4],
            [beat, hitX],
            [rejoin, start],
            [home, start],
            [end, from.x],
          ]);
      const y = swims
        ? track(t, [
            [0, poolY],
            [ready, ground],
            [home, ground],
            [end, poolY],
          ])
        : track(t, [
            [0, from.y],
            [ready, ground],
            [home, ground],
            [end, from.y],
          ]);
      const lift =
        (swims ? arc(t, 0, ready, 26) + arc(t, home, end, 26) : 0) + arc(t, beat, beat + 0.4, 5);
      return {
        x,
        y: out ? y - BALL_R : y,
        left: t < home ? left : from.x < start,
        ball: !out,
        lift,
        moving: true,
        mood: t > beat && t < home ? 'happy' : 'open',
        tuck: false,
        blush: false,
      };
    },
    to(t) {
      const hurt = t >= beat && t < rejoin;
      return {
        ...calm,
        x: track(t, [
          [beat, to.x],
          [beat + 0.25, shoved],
          [beat + 0.4, shoved],
          [rejoin, to.x],
        ]),
        y: to.y,
        left: to.left,
        ball: to.ball,
        lift: arc(t, beat, beat + 0.3, 7),
        mood: hurt ? 'shock' : 'open',
        tuck: to.kind === 'turtle' && t > beat + 0.3 && t < rejoin - 0.1,
      };
    },
  };
}

/** A slow, determined walk over, a long look, then one tiny bonk. */
function headbutt(from: Stand, to: Stand, L: Layout): Antic {
  const edge = from.kind === 'turtle' && inPool(to) ? poolEdge(L, from.x) : null;
  const dir = edge ? (edge.left ? 1 : -1) : from.x >= to.x ? 1 : -1;
  const gap = reach(from) + reach(to) + 4;
  const tx = edge ? edge.px : to.x;
  const ty = edge ? edge.py : to.y;
  const sx = edge ? edge.sx : to.x + dir * gap;
  const sy = edge ? edge.sy : from.kind === to.kind ? to.y : from.y;
  const far = Math.hypot(sx - from.x, sy - from.y);
  const ready = clamp(far / WALK, 0.9, 3.2);
  const lunge = ready + 0.6;
  const beat = lunge + 0.12;
  const rejoin = beat + 0.75;
  const home = rejoin + 0.35;
  const end = home + clamp((far / WALK) * 0.7, 0.7, 2.2);
  // Not off the side of a small screen.
  const room = to.ball ? (dir > 0 ? to.x - L.bx0 : L.bx1 - to.x) + 5 : 5;
  const push = Math.min(to.ball ? 12 : 5, Math.max(3, room));
  return {
    kind: 'hit',
    beat,
    again: ready + 0.3,
    rejoin,
    end,
    splashes: edge ? [{ t: beat, x: tx - dir * 2, y: ty + 6 }] : [],
    from(t) {
      const x = track(
        t,
        [
          [0, from.x],
          [ready, sx],
          [ready + 0.3, sx],
          [lunge, sx + dir * 2],
          [beat, sx - dir * 4],
          [beat + 0.3, sx],
          [home, sx],
          [end, from.x],
        ],
        false,
      );
      const y = track(
        t,
        [
          [0, from.y],
          [ready, sy],
          [home, sy],
          [end, from.y],
        ],
        false,
      );
      const walking = t < ready || t > home;
      return {
        ...calm,
        x,
        y,
        left: t > home ? from.x < sx : t < ready * 0.85 && far > 4 ? sx < from.x : dir > 0,
        ball: from.ball,
        moving: walking,
        mood: t > beat + 0.1 && t < home ? 'happy' : 'open',
      };
    },
    to(t) {
      const come = edge ? Math.min(ready, 1.4) : 0;
      const at = (a: number, b: number) =>
        edge
          ? track(t, [
              [ready - come, a],
              [ready, b],
              [home, b],
              [end, a],
            ])
          : a;
      const x =
        at(to.x, tx) -
        dir *
          track(t, [
            [beat, 0],
            [beat + 0.2, push],
            [rejoin, 0],
          ]);
      return {
        ...calm,
        x,
        y: at(to.y, ty),
        // Looks at whoever is coming.
        left: t > home ? to.left : dir < 0,
        ball: to.ball,
        lift: arc(t, beat, beat + 0.25, 4),
        moving: edge !== null && t < ready,
        mood: t >= beat && t < rejoin ? 'shock' : 'open',
      };
    },
  };
}

/** Both come together (at the edge of the pool if one of them swims), and smooch. */
function kiss(from: Stand, to: Stand, L: Layout): Antic {
  const mixed = inPool(from) !== inPool(to);
  let a: { x: number; y: number };
  let b: { x: number; y: number };
  let dir: number;
  if (mixed) {
    const walker = inPool(from) ? to : from;
    // A ball is wider than a turtle and rolls a little lower.
    const wide = walker.ball ? 3 : 0;
    const e = poolEdge(L, walker.x);
    const out = e.left ? 1 : -1;
    const stand = { x: e.sx + out * wide, y: e.sy + (walker.ball ? 4 : 0) };
    const swim = { x: e.px, y: e.py };
    a = walker === from ? stand : swim;
    b = walker === from ? swim : stand;
    dir = a.x > b.x ? 1 : -1;
  } else {
    const gap = reach(from) + reach(to) + 2;
    const lo = inPool(from) ? L.cx - L.rx * 0.6 : L.bx0;
    const hi = inPool(from) ? L.cx + L.rx * 0.6 : L.bx1;
    const mid = clamp((from.x + to.x) / 2, lo + gap / 2, hi - gap / 2);
    dir = from.x >= to.x ? 1 : -1;
    a = { x: mid + (dir * gap) / 2, y: from.y };
    b = { x: mid - (dir * gap) / 2, y: to.y };
  }
  const far = Math.max(Math.hypot(a.x - from.x, a.y - from.y), Math.hypot(b.x - to.x, b.y - to.y));
  const ready = clamp(far / 34, 0.6, 2.4);
  const beat = ready + 0.45;
  const rejoin = beat + 1.5;
  const home = rejoin + 0.2;
  const end = home + clamp(far / 34, 0.6, 2.4);
  const pose = (s: Stand, p: { x: number; y: number }, side: number, t: number): Pose => {
    const at = (u: number, v: number) =>
      track(t, [
        [0, u],
        [ready, v],
        [home, v],
        [end, u],
      ]);
    const lean = track(t, [
      [ready + 0.15, 0],
      [beat, 2],
      [beat + 0.45, 2],
      [beat + 0.8, 0],
    ]);
    const walking = t < ready || t > home;
    return {
      ...calm,
      x: at(s.x, p.x) - side * lean,
      y: at(s.y, p.y),
      left:
        t > home ? s.x < p.x : t < ready * 0.85 && Math.abs(p.x - s.x) > 4 ? p.x < s.x : side > 0,
      ball: s.ball,
      moving: walking,
      mood: t > beat - 0.15 && t < beat + 0.45 ? 'sleep' : t >= beat && t < home ? 'happy' : 'open',
      blush: t > ready && t < end,
    };
  };
  return {
    kind: 'kiss',
    beat,
    again: ready,
    rejoin,
    end,
    splashes: [],
    from: (t) => pose(from, a, dir, t),
    to: (t) => pose(to, b, -dir, t),
  };
}
