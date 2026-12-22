import { describe, expect, it } from 'vitest';
import { planAntic, type AnticKind, type Stand } from './antics.ts';
import { DIZZY_MS, DizzyMeter } from './dizzy.ts';
import { BALL_R, layoutFor } from './world.ts';

const SIZES = [
  [300, 192],
  [240, 154],
  [110, 226],
  [130, 268],
] as const;

/** Every pairing, at a few places each character can be. */
function* cases() {
  for (const [W, H] of SIZES) {
    const L = layoutFor(W, H);
    const turtles: Stand[] = [L.tx0, (L.tx0 + L.tx1) / 2, L.tx1].map((x) => ({
      kind: 'turtle',
      ball: false,
      x,
      y: L.tY,
      left: false,
    }));
    const fish: Stand[] = [
      ...[-0.5, 0, 0.5].map((k) => ({
        kind: 'fish' as const,
        ball: false,
        x: L.cx + L.rx * k,
        y: L.cy + 2,
        left: false,
      })),
      { kind: 'fish', ball: true, x: L.bx0, y: L.tY + 4, left: false },
      { kind: 'fish', ball: true, x: L.bx1, y: L.tY + 4, left: true },
    ];
    for (const kind of ['hit', 'kiss'] as AnticKind[])
      for (const a of turtles)
        for (const b of fish)
          for (const [from, to] of [
            [a, b],
            [b, a],
          ] as const)
            yield { W, H, L, kind, from, to, plan: planAntic(kind, from, to, L) };
  }
}

describe('hits and kisses', () => {
  it('start and end where both characters were', () => {
    for (const { plan, from, to } of cases()) {
      for (const at of [0, plan.end]) {
        for (const [pose, s] of [
          [plan.from(at), from],
          [plan.to(at), to],
        ] as const) {
          expect(pose.x).toBeCloseTo(s.x, 3);
          expect(pose.y).toBeCloseTo(s.y, 3);
          expect(pose.ball).toBe(s.ball);
          expect(Math.abs(pose.lift)).toBeLessThan(0.01);
        }
      }
    }
  });

  it('bring both side by side on the beat, and stay on the screen', () => {
    for (const { plan, W } of cases()) {
      const a = plan.from(plan.beat);
      const b = plan.to(plan.beat);
      expect(Math.abs(a.x - b.x)).toBeLessThan(28);
      expect(Math.abs(a.x - b.x)).toBeGreaterThan(12);
      for (let t = 0; t <= plan.end; t += 0.05)
        for (const p of [plan.from(t), plan.to(t)]) {
          const half = p.ball ? BALL_R : 10;
          expect(p.x).toBeGreaterThanOrEqual(half - 3);
          expect(p.x).toBeLessThanOrEqual(W - half + 3);
        }
    }
  });

  it('never jump, also when done again at once', () => {
    for (const { plan } of cases()) {
      for (const who of ['from', 'to'] as const) {
        const rejoin = plan[who](plan.rejoin);
        const again = plan[who](plan.again);
        expect(Math.hypot(rejoin.x - again.x, rejoin.y - again.y)).toBeLessThan(1);
        // The biggest step is checked once at the end: an expect for each one takes seconds.
        let most = 0;
        for (let t = 0; t < plan.end; t += 0.01) {
          const p = plan[who](t);
          const q = plan[who](t + 0.01);
          // Popping into the ball moves `y` from the fish's middle to the ball's foot.
          const y = (v: typeof p) => (v.ball ? v.y - BALL_R : v.y);
          const dy = p.ball === q.ball ? p.y - q.y : y(p) - y(q);
          const step = Math.hypot(p.x - q.x, dy);
          most = Math.max(most, step);
        }
        expect(most).toBeLessThan(4);
      }
    }
  });
});

describe('DizzyMeter', () => {
  it('takes five quick hits', () => {
    const m = new DizzyMeter();
    for (let i = 0; i < 4; i++) expect(m.hit('a', i * 1000)).toBe(false);
    expect(m.hit('b', 4000)).toBe(false);
    expect(m.hit('a', 4000)).toBe(true);
    expect(m.hit('a', 5000)).toBe(false);
  });

  it('forgets hits that were a while ago, and counts several at once', () => {
    const m = new DizzyMeter();
    m.hit('a', 0, 4);
    expect(m.hit('a', DIZZY_MS + 1)).toBe(false);
    expect(m.hit('a', DIZZY_MS + 2, 5)).toBe(true);
  });
});
