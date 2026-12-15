import { describe, expect, it } from 'vitest';
import { err, ok, SERVER_PAUSED, toAppError } from './index.ts';

describe('Result helpers', () => {
  it('wraps values', () => {
    expect(ok(3)).toEqual({ ok: true, value: 3 });
  });

  it('maps every error code to a user-safe message', () => {
    const codes = [
      'offline',
      'paused',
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

describe('toAppError', () => {
  it('recognises a paused Supabase project however a client reports it', () => {
    expect(toAppError(new Error(SERVER_PAUSED)).code).toBe('paused');
    // postgrest-js and storage-js wrap fetch failures into their own messages.
    expect(toAppError({ message: `Error: ${SERVER_PAUSED}`, code: '' }).code).toBe('paused');
    expect(toAppError({ name: 'AuthRetryableFetchError', message: SERVER_PAUSED }).code).toBe(
      'paused',
    );
    expect(toAppError({ status: 540, message: 'x' }).code).toBe('paused');
  });

  it('maps server reason codes raised by RPCs', () => {
    expect(toAppError({ code: 'P0001', message: 'rate_limited' }).code).toBe('rate_limited');
    expect(toAppError({ code: 'P0001', message: 'already_in_space' })).toMatchObject({
      code: 'conflict',
      reason: 'already_in_space',
    });
  });

  it('maps Postgres codes', () => {
    expect(toAppError({ code: '42501', message: 'new row violates row-level security' }).code).toBe(
      'forbidden',
    );
    expect(toAppError({ code: '23505', message: 'duplicate key' }).code).toBe('conflict');
    expect(toAppError({ code: '23514', message: 'check' }).code).toBe('validation');
  });

  it('maps auth error codes', () => {
    expect(toAppError({ code: 'invalid_credentials', status: 400 })).toMatchObject({
      code: 'auth',
      reason: 'invalid_credentials',
    });
    expect(toAppError({ code: 'weak_password', status: 422 }).reason).toBe('weak_password');
  });

  it('detects network failures', () => {
    expect(toAppError(new TypeError('Failed to fetch')).code).toBe('offline');
  });

  it('never forwards raw server text', () => {
    const e = toAppError({ code: 'XX000', message: 'secret internal detail' });
    expect(e.code).toBe('server');
    expect(e.message).not.toContain('secret');
  });
});
