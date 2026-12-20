// Draws the living scene into a small canvas every frame: water, light, weather and the two
// characters. Framework-free; PoolScene.svelte owns the canvas and feeds it state.

import type { AccessoryId, AvatarDesign } from '@tidepool/core';
import { accentFor, heart, sprite, type Expr, type Kind } from './sprites.ts';
import type { Phase, Season, Weather } from './time.ts';
import { canvas, clamp, ctx2d, ell, hs } from './util.ts';
import { drawWear } from './wear.ts';
import { BALL_R, buildWorld, layoutFor, paletteFor, type Layout, type World } from './world.ts';

export interface SceneActor {
  readonly id: string;
  readonly kind: Kind;
  /** True for the person looking at this screen. */
  readonly me: boolean;
  /** Fish only: rolls around the beach in a water ball instead of swimming in the pool. */
  readonly ball: boolean;
  readonly asleep: boolean;
  /** Something the character wears (unlocked by the two of you over time). */
  readonly accessory?: AccessoryId | null;
  /** Colours and painted pixels the person chose for their character. */
  readonly design?: AvatarDesign | null;
}

export interface SceneState {
  readonly actors: readonly SceneActor[];
  readonly phase: Phase;
  readonly season: Season;
  readonly weather: Weather;
  /** Keepsake shells on the sand. */
  readonly shells: number;
  /** Bubbles drift up through the tidepool (never with reduced motion). */
  readonly bubbles?: boolean;
}

/** Where to put an actor's name tag, in art pixels (top-left of the tag). */
export interface LabelPos {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly state: 'awake' | 'asleep' | 'hiding';
}

export interface Ball {
  x: number;
  left: boolean;
  roll: number;
}

/** Roll the ball toward `target`, no faster than `speed` art px/s, turning to face where it goes. */
export function stepBall(b: Ball, target: number, dt: number, speed = 20): void {
  const dx = clamp(target - b.x, -speed * dt, speed * dt);
  if (Math.abs(dx) > 0.01) b.left = dx < 0;
  b.x += dx;
  b.roll += dx / BALL_R;
}

/** How far behind the turtle the ball rolls. */
export const BALL_GAP = BALL_R + 17;

interface Placed {
  a: SceneActor;
  x: number;
  y: number;
  left: boolean;
  box: readonly [number, number, number, number];
  cx: number;
  cy: number;
  top: number;
}

const TINT: Record<Phase, string | null> = {
  dawn: '#f2d0dc',
  day: null,
  dusk: '#eeac8c',
  night: '#4a5a9e',
};
const WTINT: Partial<Record<Weather, string>> = {
  cloudy: '#dde0ea',
  rain: '#a6b0c8',
  fog: '#e2e6ec',
  rainbow: '#f2f0f6',
};
const LIGHT: Record<Phase, number> = { night: 1, dusk: 0.7, dawn: 0.25, day: 0 };

interface Particle {
  x: number;
  y: number;
  s: number;
  p: number;
  ty: number;
}

export class PoolEngine {
  readonly #cv: HTMLCanvasElement;
  readonly #g: CanvasRenderingContext2D;
  #still: boolean;
  readonly #onLabels: (labels: LabelPos[]) => void;
  #W = 0;
  #H = 0;
  #L: Layout | null = null;
  #world: World | null = null;
  #worldKey = '';
  #state: SceneState = { actors: [], phase: 'day', season: 'summer', weather: 'clear', shells: 0 };
  #raf = 0;
  #last = 0;
  #t = 0;
  #clocks = new Map<string, number>();
  #balls = new Map<string, Ball>();
  #poke = new Map<string, number>();
  #heart: { from: string; to: string; t: number } | null = null;
  #happy = new Map<string, number>();
  #rings: { x: number; y: number; t: number }[] = [];
  #bubbles: { x: number; y: number; t: number; life: number; big: boolean }[] = [];
  #splash: { x: number; y: number; t: number }[] = [];
  #parts: Particle[] = [];
  #placed: Placed[] = [];
  #glow = new Map<string, HTMLCanvasElement>();
  #cloud = new Map<string, HTMLCanvasElement>();

  constructor(
    cv: HTMLCanvasElement,
    opts: { reducedMotion: boolean; onLabels: (labels: LabelPos[]) => void },
  ) {
    this.#cv = cv;
    this.#g = ctx2d(cv);
    this.#still = opts.reducedMotion;
    this.#onLabels = opts.onLabels;
  }

  get size(): { W: number; H: number } {
    return { W: this.#W, H: this.#H };
  }

  resize(W: number, H: number): void {
    if (W === this.#W && H === this.#H) return;
    this.#W = this.#cv.width = W;
    this.#H = this.#cv.height = H;
    this.#g.imageSmoothingEnabled = false;
    this.#L = layoutFor(W, H);
    this.#worldKey = '';
    this.#balls.clear();
    this.#parts = [];
    this.#draw(0);
  }

  setState(s: SceneState): void {
    this.#state = s;
    if (!this.#raf) this.#draw(0);
  }

  start(): void {
    const tick = (now: number) => {
      this.#raf = requestAnimationFrame(tick);
      if (document.hidden) return;
      const dt = Math.min(0.1, (now - this.#last) / 1000);
      if (now - this.#last < 33) return;
      this.#last = now;
      const busy = this.#heart !== null || [...this.#happy.values()].some((v) => v > this.#t);
      if (this.#still && !busy) return;
      this.#draw(dt);
    };
    this.#last = performance.now();
    this.#raf = requestAnimationFrame(tick);
  }

  /** Follow the system's reduced-motion setting when it changes; redraws a still frame. */
  setReducedMotion(still: boolean): void {
    if (still === this.#still) return;
    this.#still = still;
    this.#draw(0);
  }

  stop(): void {
    cancelAnimationFrame(this.#raf);
    this.#raf = 0;
  }

  /** The actor under a point, in art pixels. */
  actorAt(x: number, y: number): SceneActor | null {
    for (const p of [...this.#placed].reverse()) {
      const [bx, by, bw, bh] = p.box;
      if (x >= bx && x < bx + bw && y >= by && y < by + bh) return p.a;
    }
    return null;
  }

  /** A heart flies from one actor to the other; the receiver hops happily. */
  sendHeart(from: string, to: string): void {
    if (this.#heart) return;
    this.#heart = { from, to, t: this.#t };
  }

  /** A gentle boop: the turtle hides in its shell, the fish jumps. */
  poke(id: string): void {
    this.#poke.set(id, this.#t + 1.4);
  }

  // ---------------------------------------------------------------------------

  #glowSpr(r: number, c: string): HTMLCanvasElement {
    const k = `${r}${c}`;
    let cv = this.#glow.get(k);
    if (cv) return cv;
    const s = r * 2 + 1;
    cv = canvas(s, s);
    const g = ctx2d(cv);
    g.fillStyle = c;
    for (let y = 0; y < s; y++)
      for (let x = 0; x < s; x++) {
        const d = Math.hypot(x - r, (y - r) * 1.5) / r;
        if (d > 1) continue;
        g.globalAlpha = d < 0.3 ? 0.42 : d < 0.6 ? 0.26 : 0.12;
        g.fillRect(x, y, 1, 1);
      }
    this.#glow.set(k, cv);
    return cv;
  }

  #cloudSpr(rx: number, ry: number, seed: number): HTMLCanvasElement {
    const k = `${Math.round(rx)}:${seed}`;
    let cv = this.#cloud.get(k);
    if (cv) return cv;
    const w = Math.ceil(rx * 2.4);
    const h = Math.ceil(ry * 2.4);
    cv = canvas(w, h);
    const g = ctx2d(cv);
    g.fillStyle = '#1c2a44';
    const blobs = [
      [0.35, 0.55, 0.32, 0.4],
      [0.6, 0.45, 0.35, 0.45],
      [0.8, 0.6, 0.2, 0.3],
      [0.2, 0.62, 0.18, 0.25],
    ] as const;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (
          blobs.some(
            ([bx, by, brx, bry]) => ((x / w - bx) / brx) ** 2 + ((y / h - by) / bry) ** 2 <= 1,
          )
        )
          g.fillRect(x, y, 1, 1);
    this.#cloud.set(k, cv);
    return cv;
  }

  #ensureWorld(L: Layout): World {
    const s = this.#state;
    const lit = s.phase === 'night' || s.phase === 'dusk';
    const key = [this.#W, this.#H, s.season, s.weather, lit, s.shells].join('|');
    if (!this.#world || key !== this.#worldKey) {
      this.#world = buildWorld(this.#W, this.#H, L, paletteFor(s.season, s.weather), lit, s.shells);
      this.#worldKey = key;
      this.#parts = [];
    }
    return this.#world;
  }

  #draw(dt: number): void {
    const L = this.#L;
    if (!L || !this.#W) return;
    const g = this.#g;
    const W = this.#W;
    const H = this.#H;
    const s = this.#state;
    const C = paletteFor(s.season, s.weather);
    const world = this.#ensureWorld(L);
    if (!this.#still) this.#t += dt;
    const t = this.#t;
    const motion = this.#still ? 0 : dt;

    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.drawImage(world.canvas, 0, 0);

    // Ocean: swash, foam, drifting wave marks, sparkles.
    for (let x = 0; x < W; x++) {
      const sy = world.seaY(x);
      const sw = sy - Math.round(1.6 + 1.6 * Math.sin(t * 1.1 + x * 0.02));
      if (sw < sy) {
        g.fillStyle = C.water[3]!;
        g.fillRect(x, sw, 1, sy - sw);
      }
      g.fillStyle = '#e4f6ff';
      g.fillRect(x, sw, 1, 1);
      if (hs(x * 0.7 + Math.floor(t * 3)) > 0.3) {
        g.fillStyle = '#ffffff';
        g.fillRect(x, sw - 1, 1, 1);
      }
    }
    g.fillStyle = C.water[3]!;
    for (let k = 0; ; k++) {
      const y = L.sea + 7 + k * 6;
      if (y >= H) break;
      const sp = (k % 2 ? 1 : -1) * (2 + k);
      const span = W + 26;
      for (let i = 0; i < W / 24 + 2; i++) {
        const x = Math.round((((i * 24 + hs(k * 9 + i) * 14 + t * sp) % span) + span) % span) - 26;
        g.fillRect(x + 1, y - 1, 2, 1);
        g.fillRect(x, y, 1, 1);
        g.fillRect(x + 3, y, 1, 1);
      }
    }
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 16; i++) {
      if ((Math.floor(t * 2) + i) % 4) continue;
      g.fillRect(
        Math.floor(hs(i * 2.7) * W),
        L.sea + 4 + Math.floor(hs(i * 5.3) * (H - L.sea - 4)),
        1,
        1,
      );
    }

    // Tidepool: sparkles, seaweed, ripples.
    const pp = world.poolPix;
    const np = pp.length / 2;
    const poolAt = (i: number): [number, number] => {
      const j = Math.floor(clamp(i, 0, 0.9999) * np) * 2;
      return [pp[j] ?? 0, pp[j + 1] ?? 0];
    };
    if (np) {
      g.fillStyle = '#e8fbff';
      for (let i = 0; i < 14; i++) {
        if ((Math.floor(t * 2.5) + i) % 5) continue;
        const [x, y] = poolAt(hs(i * 3.9));
        g.fillRect(x, y, 3, 1);
      }
    }
    const weeds = [
      [-0.75, 0.1, 7],
      [-0.62, -0.2, 5],
      [0.7, -0.1, 8],
      [0.8, 0.15, 5],
      [-0.2, -0.5, 4],
      [0.32, -0.45, 5],
    ] as const;
    weeds.forEach(([fx, fy, h], i) => {
      const bx = Math.round(L.cx + fx * L.rx);
      const by = Math.round(L.cy + fy * L.ry) + 3;
      for (let j = 0; j < h; j++) {
        g.fillStyle = j % 3 === 0 ? '#7ad08a' : '#3f9a5a';
        g.fillRect(bx + Math.round(Math.sin(t * 2 + j * 0.5 + i) * (j / h) * 1.6), by - j, 1, 1);
      }
    });

    // Ambient bubbles: a few at a time rise from the pool floor, wobble and pop.
    if (s.bubbles && !this.#still && np) {
      if (this.#bubbles.length < 6 && Math.random() < dt * 1.4) {
        const [x, y] = poolAt(Math.random());
        this.#bubbles.push({ x, y, t, life: 1.6 + Math.random() * 1.4, big: Math.random() < 0.35 });
      }
      this.#bubbles = this.#bubbles.filter((b) => t - b.t < b.life);
      for (const b of this.#bubbles) {
        const k = (t - b.t) / b.life;
        const x = Math.round(b.x + Math.sin((t - b.t) * 5 + b.y) * 0.8);
        const y = Math.round(b.y - k * 9);
        g.globalAlpha = k > 0.8 ? (1 - k) * 5 * 0.8 : 0.8;
        g.fillStyle = '#e8fbff';
        if (b.big && k > 0.25) {
          g.fillRect(x, y - 1, 1, 1);
          g.fillRect(x - 1, y, 1, 1);
          g.fillRect(x + 1, y, 1, 1);
          g.fillRect(x, y + 1, 1, 1);
        } else g.fillRect(x, y, 1, 1);
      }
      g.globalAlpha = 1;
    } else this.#bubbles.length = 0;
    if (
      s.weather === 'rain' &&
      s.season !== 'winter' &&
      !this.#still &&
      np &&
      Math.random() < 0.5
    ) {
      const [x, y] = poolAt(Math.random());
      this.#rings.push({ x, y, t: t - 0.5 });
    }
    this.#rings = this.#rings.filter((r) => t - r.t < 1);
    g.fillStyle = '#e8fbff';
    for (const r of this.#rings) {
      const rr = 2 + (t - r.t) * 9;
      for (let a = 0; a < 6.28; a += 0.35)
        g.fillRect(
          Math.round(r.x + Math.cos(a) * rr),
          Math.round(r.y + Math.sin(a) * rr * 0.45),
          1,
          1,
        );
    }

    // The castle flag, in the colour of whoever isn't looking.
    {
      const [fx, fy] = world.flag;
      const partner = s.actors.find((a) => !a.me) ?? s.actors[0];
      const c = accentFor(partner?.kind ?? 'turtle', partner?.design);
      const fr = this.#still ? 0 : Math.floor(t * (s.weather === 'wind' ? 8 : 3)) % 3;
      g.fillStyle = '#5a3a24';
      g.fillRect(fx, fy - 9, 1, 9);
      for (let j = 0; j < 4; j++)
        for (let i = 1; i <= 6 - (j >> 1); i++) {
          g.fillStyle = j === 0 ? c.l : j === 3 ? c.d : c.a;
          g.fillRect(fx + i, fy - 9 + j + (Math.sin(i * 0.9 - fr * 2) > 0.3 ? 1 : 0), 1, 1);
        }
    }

    // Cloud shadows drift over the ground.
    const nClouds =
      s.weather === 'rain' ? 6 : s.weather === 'cloudy' ? 5 : s.weather === 'rainbow' ? 2 : 0;
    for (let i = 0; i < nClouds; i++) {
      const cv = this.#cloudSpr(22 + hs(i) * 20, 10 + hs(i + 2) * 8, i);
      const span = W + cv.width;
      const x =
        Math.round(
          (((hs(i * 3.7) * W + t * (s.weather === 'wind' ? 14 : 4)) % span) + span) % span,
        ) - cv.width;
      g.globalAlpha = 0.13;
      g.drawImage(cv, x, Math.round(hs(i * 5.3) * H - cv.height / 2));
      g.globalAlpha = 1;
    }

    this.#drawActors(L, t, motion);
    this.#weather(L, t, motion);
    this.#light(world, t);
  }

  #drawActors(L: Layout, t: number, dt: number): void {
    const g = this.#g;
    const s = this.#state;
    const placed: Placed[] = [];
    const labels: LabelPos[] = [];
    const blink = (seed: number) => !this.#still && (t + seed) % 4.3 < 0.18;
    const isHappy = (id: string) => (this.#happy.get(id) ?? -1) > t;
    const expr = (a: SceneActor, i: number): Expr =>
      a.asleep
        ? 'sleep'
        : a.kind === 'fish' && (this.#poke.get(a.id) ?? -1) > t
          ? 'shock'
          : isHappy(a.id)
            ? 'happy'
            : blink(i * 1.7)
              ? 'blink'
              : 'open';
    const hop = (a: SceneActor) => {
      let b = isHappy(a.id)
        ? -Math.round(Math.abs(Math.sin(((this.#happy.get(a.id) ?? 0) - t) * 9)) * 3)
        : 0;
      const pk = this.#poke.get(a.id) ?? -1;
      if (a.kind === 'fish' && pk > t) b -= Math.round(Math.abs(Math.sin((pk - t) * 12)) * 3);
      return b;
    };
    const clock = (a: SceneActor, i: number, paused: boolean) => {
      const v = (this.#clocks.get(a.id) ?? i * 3) + (paused ? 0 : dt);
      this.#clocks.set(a.id, v);
      return v;
    };
    const frame = (a: SceneActor, fps: number, paused: boolean) =>
      this.#still || paused ? 1 : Math.floor(t * fps) % 4;

    // Positions.
    let turtle: { x: number; left: boolean } | null = null;
    const sandy: {
      a: SceneActor;
      i: number;
      tuck: boolean;
      x: number;
      y: number;
      left: boolean;
      roll: number;
    }[] = [];
    const swimmers: { a: SceneActor; i: number; x: number; y: number; left: boolean }[] = [];
    s.actors.forEach((a, i) => {
      if (a.kind !== 'turtle') return;
      const tuck = !a.asleep && (this.#poke.get(a.id) ?? -1) > t;
      const k = clock(a, i, a.asleep || tuck) * 0.2 + 2 + i * 2;
      const x = L.tx0 + (L.tx1 - L.tx0) * (0.5 + 0.5 * Math.sin(k));
      const left = Math.cos(k) < 0;
      turtle ??= { x, left };
      sandy.push({ a, i, tuck, x, y: L.tY, left, roll: 0 });
    });
    s.actors.forEach((a, i) => {
      if (a.kind !== 'fish') return;
      if (a.ball) {
        const k = clock(a, i, a.asleep) * 0.2 + 2;
        const own = L.tx0 + (L.tx1 - L.tx0) * (0.5 + 0.5 * Math.sin(k));
        const tt = turtle as { x: number; left: boolean } | null;
        const target = clamp(tt ? tt.x + (tt.left ? 1 : -1) * BALL_GAP : own, L.bx0, L.bx1);
        let b = this.#balls.get(a.id);
        if (!b) {
          b = { x: target, left: tt?.left ?? false, roll: 0 };
          this.#balls.set(a.id, b);
        }
        if (!a.asleep) stepBall(b, target, dt);
        sandy.push({ a, i, tuck: false, x: b.x, y: L.tY + 4, left: b.left, roll: b.roll });
      } else {
        this.#balls.delete(a.id);
        const k = clock(a, i, a.asleep) * 0.38 + i * 2.5;
        swimmers.push({
          a,
          i,
          x: L.cx + L.rx * 0.5 * Math.sin(k),
          y: L.cy + L.ry * 0.25 * Math.sin(2 * k) + 2,
          left: Math.cos(k) < 0,
        });
      }
    });

    const zzz = (x: number, y: number) => {
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 2; i++) {
        if (this.#still && i) continue;
        const zy = Math.floor((t * 3 + i * 6) % 12);
        const zx = x + i * 3;
        g.globalAlpha = 1 - zy / 12;
        g.fillRect(zx, y - zy, 3, 1);
        g.fillRect(zx + 1, y + 1 - zy, 1, 1);
        g.fillRect(zx, y + 2 - zy, 3, 1);
      }
      g.globalAlpha = 1;
    };
    const blit = (cv: HTMLCanvasElement, x0: number, y0: number, left: boolean) => {
      g.save();
      if (left) {
        g.translate(x0 * 2 + cv.width, 0);
        g.scale(-1, 1);
      }
      g.drawImage(cv, x0, y0);
      g.restore();
    };
    const shadow = (cx: number, cy: number, rx: number, ry: number, c: string, a: number) => {
      g.fillStyle = c;
      g.globalAlpha = a;
      ell(cx, cy, rx, ry, (x, y) => g.fillRect(x, y, 1, 1));
      g.globalAlpha = 1;
    };

    const wear = (
      a: SceneActor,
      fr: number,
      tuck: boolean,
      x0: number,
      y0: number,
      w: number,
      left: boolean,
    ) => {
      if (a.accessory) drawWear(g, a.accessory, a.kind, fr, tuck, x0, y0, w, left);
    };

    const drawTurtle = (e: (typeof sandy)[number]) => {
      const fr = frame(e.a, 5, e.a.asleep || e.tuck);
      const cv = sprite('turtle', fr, expr(e.a, e.i), e.tuck, e.a.design);
      const x0 = Math.round(e.x - cv.width / 2);
      const y0 = Math.round(e.y - cv.height) + hop(e.a);
      shadow(e.x - 1, e.y - 1, 10, 2, '#4a2e3a', 0.28);
      blit(cv, x0, y0, e.left);
      wear(e.a, fr, e.tuck, x0, y0, cv.width, e.left);
      if (e.a.asleep) zzz(x0 + cv.width - 6, y0);
      placed.push({
        a: e.a,
        x: e.x,
        y: e.y,
        left: e.left,
        box: [x0, y0, cv.width, cv.height],
        cx: x0 + (cv.width >> 1),
        cy: y0 + (cv.height >> 1),
        top: y0,
      });
      labels.push({
        id: e.a.id,
        x: x0 + 2,
        y: y0 - 1,
        state: e.a.asleep ? 'asleep' : e.tuck ? 'hiding' : 'awake',
      });
    };

    const drawBall = (e: (typeof sandy)[number]) => {
      const R = BALL_R;
      const fr = frame(e.a, 6, e.a.asleep);
      const cv = sprite('fish', fr, expr(e.a, e.i), false, e.a.design);
      const cx = Math.round(e.x);
      const cy = Math.round(e.y) - R + hop(e.a);
      const inR = (x: number, y: number, r: number) => x * x + y * y <= r * r + r * 0.8;
      const each = (fn: (x: number, y: number) => void) => {
        for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) fn(x, y);
      };
      shadow(cx + 1, Math.round(e.y) + 1, R - 2, 2, '#4a2e3a', 0.26);
      const surf = 2 + (e.a.asleep || this.#still ? 0 : Math.round(Math.sin(t * 3) * 0.6));
      each((x, y) => {
        if (!inR(x, y, R - 1)) return;
        g.globalAlpha = y === surf + 1 ? 0.85 : y > surf ? 0.5 : 0.16;
        g.fillStyle = y === surf + 1 ? '#c8f2ff' : y > surf ? '#5ec0e6' : '#e4f8ff';
        g.fillRect(cx + x, cy + y, 1, 1);
      });
      g.globalAlpha = 1;
      const fx = cx - (cv.width >> 1);
      const fy =
        cy - (cv.height >> 1) + 1 + (e.a.asleep || this.#still ? 0 : Math.floor(t * 2) % 2);
      blit(cv, fx, fy, e.left);
      wear(e.a, fr, false, fx, fy, cv.width, e.left);
      g.fillStyle = '#5ec0e6';
      g.globalAlpha = 0.22;
      each((x, y) => {
        if (y >= surf + 2 && inR(x, y, R - 1)) g.fillRect(cx + x, cy + y, 1, 1);
      });
      each((x, y) => {
        if (!inR(x, y, R) || inR(x, y, R - 1)) return;
        g.globalAlpha = 1;
        g.fillStyle = '#2a5a78';
        g.fillRect(cx + x, cy + y, 1, 1);
      });
      each((x, y) => {
        if (!inR(x, y, R - 1) || inR(x, y, R - 2)) return;
        const ul = x + y < 0;
        g.globalAlpha = ul ? 0.75 : 0.45;
        g.fillStyle = ul ? '#ffffff' : '#9ad8ee';
        g.fillRect(cx + x, cy + y, 1, 1);
      });
      g.globalAlpha = 0.95;
      g.fillStyle = '#ffffff';
      for (let a = 3.55; a < 4.3; a += 0.12)
        g.fillRect(
          cx + Math.round(Math.cos(a) * (R - 4)),
          cy + Math.round(Math.sin(a) * (R - 4)),
          1,
          1,
        );
      g.fillRect(cx - 5, cy - 7, 2, 2);
      // Marks on the glass turn as it rolls.
      g.globalAlpha = 0.8;
      g.fillStyle = '#bfe9f7';
      for (let i = 0; i < 3; i++) {
        const a = e.roll + i * 2.094;
        g.fillRect(
          cx + Math.round(Math.cos(a) * (R - 2)),
          cy + Math.round(Math.sin(a) * (R - 2)),
          1,
          1,
        );
      }
      g.globalAlpha = 1;
      if (e.a.asleep) zzz(cx + R - 4, cy - R);
      placed.push({
        a: e.a,
        x: e.x,
        y: e.y,
        left: e.left,
        box: [cx - R, cy - R, R * 2 + 1, R * 2 + 1],
        cx,
        cy,
        top: cy - R,
      });
      labels.push({
        id: e.a.id,
        x: cx - R + 2,
        y: cy - R - 1,
        state: e.a.asleep ? 'asleep' : 'awake',
      });
    };

    sandy
      .sort((a, b) => a.y - b.y)
      .forEach((e) => (e.a.kind === 'turtle' ? drawTurtle(e) : drawBall(e)));

    for (const e of swimmers) {
      const fr = frame(e.a, 6, e.a.asleep);
      const cv = sprite('fish', fr, expr(e.a, e.i), false, e.a.design);
      const x0 = Math.round(e.x - cv.width / 2);
      const y0 = Math.round(e.y - cv.height / 2) + hop(e.a);
      shadow(e.x, e.y + 6, 6, 1.5, paletteFor(s.season, s.weather).pool[0]!, 0.6);
      blit(cv, x0, y0, e.left);
      wear(e.a, fr, false, x0, y0, cv.width, e.left);
      if (!this.#still && Math.random() < 0.004)
        this.#rings.push({ x: x0 + (cv.width >> 1), y: y0 + (cv.height >> 1), t });
      if (e.a.asleep) zzz(x0 + cv.width - 6, y0);
      placed.push({
        a: e.a,
        x: e.x,
        y: e.y,
        left: e.left,
        box: [x0, y0, cv.width, cv.height],
        cx: x0 + (cv.width >> 1),
        cy: y0 + (cv.height >> 1),
        top: y0,
      });
      labels.push({ id: e.a.id, x: x0 + 2, y: y0 - 1, state: e.a.asleep ? 'asleep' : 'awake' });
    }
    this.#placed = placed;

    // Hearts.
    const H = heart();
    const h = this.#heart;
    if (h) {
      const a = placed.find((p) => p.a.id === h.from);
      const b = placed.find((p) => p.a.id === h.to);
      const k = Math.min(1, (t - h.t) / 1.3);
      if (a && b)
        g.drawImage(
          H,
          Math.round(a.cx + (b.cx - a.cx) * k - 4),
          Math.round(a.cy + (b.cy - a.cy) * k - Math.sin(k * Math.PI) * 18 - 4),
        );
      if (k >= 1 || !a || !b) {
        this.#heart = null;
        this.#happy.set(h.to, t + 1.4);
      }
    }
    for (const p of placed) {
      const until = this.#happy.get(p.a.id) ?? -1;
      if (until <= t) continue;
      const u = Math.round((1.4 - (until - t)) * 10);
      g.globalAlpha = clamp((until - t) / 0.6);
      for (let i = 0; i < 3; i++) g.drawImage(H, p.cx - 14 + i * 9, p.top - 8 - u - i * 2);
      g.globalAlpha = 1;
    }
    this.#onLabels(labels);
  }

  #weather(L: Layout, t: number, dt: number): void {
    const g = this.#g;
    const W = this.#W;
    const H = this.#H;
    const { weather: w, season: s } = this.#state;
    const windy = w === 'wind';
    const type =
      w === 'rain'
        ? s === 'winter'
          ? 'snow'
          : 'rain'
        : windy
          ? s === 'winter'
            ? 'snow'
            : s === 'autumn'
              ? 'leaf'
              : 'sand'
          : w === 'fog'
            ? null
            : s === 'winter'
              ? 'flurry'
              : s === 'autumn'
                ? 'leaf'
                : s === 'spring'
                  ? 'petal'
                  : null;
    const target =
      type === 'rain'
        ? Math.round((W * H) / 260)
        : type === 'snow'
          ? Math.round((W * H) / 400)
          : type === 'flurry'
            ? Math.round((W * H) / 1600)
            : type === 'sand'
              ? Math.round(W / 4)
              : type
                ? 10
                : 0;
    while (!this.#still && this.#parts.length < target)
      this.#parts.push({
        x: Math.random() * W,
        y: Math.random() * H,
        s: Math.random(),
        p: Math.random() * 6,
        ty: Math.random() * H,
      });
    if (this.#parts.length > target) this.#parts.length = target;
    for (const q of this.#parts) {
      const x = Math.round(q.x);
      const y = Math.round(q.y);
      if (type === 'rain') {
        q.y += dt * 150;
        q.x -= dt * 40;
        if (q.y > q.ty) {
          if (q.ty > L.ct) this.#splash.push({ x, y, t });
          q.y = -4;
          q.x = Math.random() * (W + 30);
          q.ty = Math.random() * H;
        }
        g.fillStyle = '#d6e4ff';
        g.globalAlpha = 0.75;
        g.fillRect(x, y, 1, 2);
        g.fillRect(x - 1, y + 2, 1, 1);
        g.globalAlpha = 1;
      } else if (type === 'snow' || type === 'flurry') {
        q.y += dt * (10 + q.s * 10);
        q.x += Math.sin(t + q.p) * dt * 6 - (windy ? dt * 30 : 0);
        if (q.y > H) {
          q.y = -2;
          q.x = Math.random() * W;
        }
        if (q.x < -2) q.x = W + 2;
        g.fillStyle = '#ffffff';
        const d = q.s > 0.75 ? 2 : 1;
        g.fillRect(x, y, d, d);
      } else if (type === 'petal' || type === 'leaf') {
        q.y += dt * (8 + q.s * 6);
        q.x += dt * (windy ? 40 : 10) + Math.sin(t * 1.3 + q.p) * dt * 10;
        if (q.y > H || q.x > W + 3) {
          q.y = -3;
          q.x = Math.random() * W - 20;
        }
        const f = Math.floor(t * 3 + q.p) % 2;
        g.fillStyle =
          type === 'petal'
            ? '#ffbcd4'
            : (['#e06a2a', '#c84a24', '#eca040'][Math.floor(q.s * 3)] ?? '#e06a2a');
        g.fillRect(x, y, 2, 1);
        g.fillRect(x + f, y + 1, 1, 1);
      } else if (type === 'sand') {
        q.x += dt * (70 + q.s * 60);
        if (q.x > W + 4) {
          q.x = -6;
          q.y = L.ct + Math.random() * (H - L.ct);
        }
        g.fillStyle = '#fff0c8';
        g.globalAlpha = 0.6;
        g.fillRect(x, y, 2 + Math.round(q.s * 2), 1);
        g.globalAlpha = 1;
      }
    }
    this.#splash = this.#splash.filter((p) => t - p.t < 0.12);
    g.fillStyle = '#e8f0ff';
    for (const p of this.#splash) {
      g.fillRect(p.x - 1, p.y, 1, 1);
      g.fillRect(p.x + 1, p.y, 1, 1);
    }
    if (w === 'rainbow') {
      const cx = W * 0.62;
      const cy = H + 20;
      const R = H * 0.95;
      const cols = ['#ff6a78', '#ffa85a', '#ffe46a', '#7ade86', '#6ab4ff', '#a080ff'];
      g.globalAlpha = 0.22;
      for (let y = 0; y < L.ct + 12; y++)
        for (let x = 0; x < W; x++) {
          const k = Math.floor((R - Math.hypot(x - cx, (y - cy) * 1.2)) / 2);
          const c = cols[k];
          if (k >= 0 && c) {
            g.fillStyle = c;
            g.fillRect(x, y, 1, 1);
          }
        }
      g.globalAlpha = 1;
    }
    if (w === 'fog') {
      g.fillStyle = '#f0f2f6';
      const bands = [
        [L.ct - 8, 10],
        [L.ct + 30, 14],
        [L.sea - 14, 12],
        [L.sea + 8, 10],
      ] as const;
      bands.forEach(([y0, h], bi) => {
        const off = Math.floor(t * (3 + bi * 2));
        for (let y = 0; y < h; y++) {
          g.globalAlpha = y < 2 || y > h - 3 ? 0.18 : 0.34;
          for (let x = -8; x < W; x += 4)
            if (hs(Math.floor((x + off) / 8) * 3.1 + bi * 17 + (y >> 2)) > 0.25)
              g.fillRect(x + (off % 4), y0 + y, 4, 1);
        }
      });
      g.globalAlpha = 0.22;
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
    }
  }

  #light(world: World, t: number): void {
    const g = this.#g;
    const W = this.#W;
    const H = this.#H;
    const { phase, weather } = this.#state;
    g.globalCompositeOperation = 'multiply';
    const tint = TINT[phase];
    if (tint) {
      g.fillStyle = tint;
      g.fillRect(0, 0, W, H);
    }
    const wt = WTINT[weather];
    if (wt) {
      g.fillStyle = wt;
      g.fillRect(0, 0, W, H);
    }
    g.globalCompositeOperation = 'source-over';
    const li = LIGHT[phase] + (phase === 'day' && weather === 'rain' ? 0.2 : 0);
    if (li > 0.5) {
      for (const [x, y, w, h, c] of world.emissive) {
        g.fillStyle = c;
        g.fillRect(x, y, w, h);
      }
      const [sx, sy] = world.signAt;
      g.fillStyle = '#ffe060';
      [
        '.xxx.xxx.',
        'x...x...x',
        'x...x...x',
        'x...x...x',
        'x...x...x',
        'x...x...x',
        'x...x...x',
      ].forEach((r, y) =>
        [...r].forEach((ch, x) => ch === 'x' && g.fillRect(sx + x + 4, sy + y + 3, 1, 1)),
      );
    }
    if (li > 0) {
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = li;
      for (const l of world.lights) {
        const r = l.r + (l.flicker && !this.#still ? Math.floor(t * 6) % 2 : 0);
        g.drawImage(this.#glowSpr(r, l.c), Math.round(l.x - r), Math.round(l.y - r));
      }
      if (phase === 'night') {
        const pp = world.poolPix;
        const np = pp.length / 2;
        g.globalAlpha = 0.9;
        g.fillStyle = '#30d8c0';
        for (let i = 0; i < 16 && np; i++) {
          if (!this.#still && Math.floor(t * 1.3 + i * 0.7) % 3 === 0) continue;
          const j = Math.floor(hs(i * 7.7 + Math.floor(t / 4 + i) * 0.13) * np) * 2;
          g.fillRect(pp[j] ?? 0, pp[j + 1] ?? 0, 1, 1);
        }
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
  }
}
