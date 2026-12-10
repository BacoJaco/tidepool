import { describe, expect, it } from 'vitest';
import { HeartBurst, heartsToday } from './hearts.ts';

const ping = (createdBy: string, createdAt: string) => ({ id: createdAt, createdBy, createdAt });

describe('heartsToday', () => {
  it('counts each side since local midnight', () => {
    const pings = [
      ping('me', '2026-12-10T07:59:00Z'), // 23:59 yesterday in Los Angeles
      ping('me', '2026-12-10T08:01:00Z'),
      ping('them', '2026-12-10T15:00:00Z'),
      ping('them', '2026-12-10T16:00:00Z'),
    ];
    const now = new Date('2026-12-10T18:00:00Z');
    expect(heartsToday(pings, 'me', now, 'America/Los_Angeles')).toEqual({ mine: 1, theirs: 2 });
    expect(heartsToday(pings, 'me', now, 'UTC')).toEqual({ mine: 2, theirs: 2 });
  });
});

describe('HeartBurst', () => {
  function setup() {
    const said: [number, boolean][] = [];
    const timers: (() => void)[] = [];
    const burst = new HeartBurst(
      (n, first) => said.push([n, first]),
      (fn) => timers.push(fn),
    );
    return { said, burst, tick: () => timers.shift()?.() };
  }

  it('announces the first heart at once and the rest as one total', () => {
    const { said, burst, tick } = setup();
    burst.arrive(1);
    burst.arrive(1);
    burst.arrive(3);
    expect(said).toEqual([[1, true]]);
    tick();
    expect(said).toEqual([
      [1, true],
      [5, false],
    ]);
    burst.arrive(1);
    expect(said.at(-1)).toEqual([1, true]);
  });

  it('says nothing more when only one heart came', () => {
    const { said, burst, tick } = setup();
    burst.arrive(1);
    tick();
    expect(said).toEqual([[1, true]]);
  });
});
