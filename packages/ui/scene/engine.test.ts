import { describe, expect, it } from 'vitest';
import { stepBall, type Ball } from './engine.ts';
import { BALL_R, layoutFor } from './world.ts';

describe('stepBall', () => {
  it('rolls toward the target no faster than its speed', () => {
    const b: Ball = { x: 0, left: false, roll: 0 };
    stepBall(b, 100, 0.5, 20);
    expect(b.x).toBe(10);
    expect(b.left).toBe(false);
    expect(b.roll).toBeCloseTo(10 / BALL_R);
  });

  it('stops on the target and turns to face where it goes', () => {
    const b: Ball = { x: 50, left: false, roll: 0 };
    stepBall(b, 48, 1, 20);
    expect(b.x).toBe(48);
    expect(b.left).toBe(true);
    stepBall(b, 48, 1, 20);
    expect(b.left).toBe(true);
    expect(b.roll).toBeCloseTo(-2 / BALL_R);
  });
});

describe('layoutFor', () => {
  it('keeps the ball lane inside the scene and above the tidepool rocks', () => {
    for (const [W, H] of [
      [300, 192],
      [240, 154],
      [110, 226],
      [130, 268],
    ] as const) {
      const L = layoutFor(W, H);
      expect(L.bx0 - BALL_R).toBeGreaterThanOrEqual(0);
      expect(L.bx1 + BALL_R).toBeLessThanOrEqual(W);
      const ballBottom = L.tY + 4;
      expect(ballBottom).toBeLessThan(L.cy - L.ry - 3);
      expect(ballBottom - BALL_R * 2).toBeGreaterThan(L.ct + 12);
    }
  });

  it('picks the tall layout for phone shapes', () => {
    expect(layoutFor(110, 226).tall).toBe(true);
    expect(layoutFor(300, 192).tall).toBe(false);
  });
});
