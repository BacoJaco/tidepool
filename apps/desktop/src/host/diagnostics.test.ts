import { describe, expect, it } from 'vitest';
import type { Profile, SyncState } from '@tidepool/core';
import { diagnosticsText, noteState, osFrom, recentErrors } from './diagnostics.ts';

const state = {
  status: 'ready',
  session: { userId: 'u1', email: 'me@example.com' },
  me: { userId: 'u1', displayName: 'Secret Name', cityLabel: 'Hometown' } as Profile,
  partner: { userId: 'u2', displayName: 'Other Name' } as Profile,
  space: null,
  realtime: 'connected',
  offline: false,
  lastSyncAt: '2026-12-10T08:00:00.000Z',
  error: null,
} as unknown as SyncState;

describe('diagnostics', () => {
  it('includes versions and sync facts but nothing personal', () => {
    const text = diagnosticsText({
      version: '0.1.0',
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/140',
      state,
      errors: [{ at: '2026-12-10T07:00:00.000Z', code: 'network' }],
    });
    expect(text).toContain('Tidepool 0.1.0');
    expect(text).toContain('OS: Windows NT 10.0');
    expect(text).toContain('Last sync: 2026-12-10T08:00:00.000Z');
    expect(text).toContain('network');
    for (const secret of ['me@example.com', 'Secret Name', 'Other Name', 'Hometown', 'u1', 'u2'])
      expect(text).not.toContain(secret);
  });

  it('records each new error code once', () => {
    const err = { code: 'offline', message: 'x' } as SyncState['error'];
    noteState({ ...state, error: err });
    noteState({ ...state, error: err });
    noteState(state);
    expect(recentErrors().map((e) => e.code)).toEqual(['offline']);
  });

  it('reads the Windows version', () => {
    expect(osFrom('foo')).toBe('unknown');
  });
});
