import { describe, expect, it } from 'vitest';
import { err, ok } from './index.ts';

describe('Result helpers', () => {
  it('wraps values', () => {
    expect(ok(3)).toEqual({ ok: true, value: 3 });
  });

  it('maps every error code to a user-safe message', () => {
    const codes = [
      'offline',
      'auth',
      'forbidden',
      'conflict',
      'rate_limited',
      'server',
      'validation',
    ] as const;
    for (const code of codes) {
      const r = err(code);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.message).not.toMatch(/^error\./);
    }
  });
});
