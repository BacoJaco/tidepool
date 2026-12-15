import { describe, expect, it } from 'vitest';
import { permissive } from './spdx.mjs';

describe('license gate', () => {
  it('allows permissive and weak-copyleft licenses', () => {
    for (const l of ['MIT', 'Apache-2.0', 'MIT OR Apache-2.0', 'BSD-3-Clause', 'MPL-2.0', 'Zlib'])
      expect(permissive(l), l).toBe(true);
  });

  it('allows a GPL-family license only when there is another choice', () => {
    expect(permissive('MIT OR GPL-3.0')).toBe(true);
    expect(permissive('(MIT AND Unicode-3.0) OR LGPL-2.1-or-later')).toBe(true);
    expect(permissive('Apache-2.0/LGPL-2.1')).toBe(true);
  });

  it('refuses GPL, LGPL, AGPL and missing licenses', () => {
    for (const l of [
      'GPL-3.0-only',
      'LGPL-2.1',
      'AGPL-3.0',
      'MIT AND GPL-2.0',
      'GPL-2.0 OR LGPL-3.0',
      '',
      null,
    ])
      expect(permissive(l), String(l)).toBe(false);
  });
});
