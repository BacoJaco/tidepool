import { describe, expect, it } from 'vitest';
import { permissive } from './spdx.mjs';

describe('license gate', () => {
  it('allows listed permissive licenses and MPL-2.0', () => {
    for (const l of [
      'MIT',
      'Apache-2.0',
      'MIT OR Apache-2.0',
      'BSD-3-Clause',
      'MPL-2.0',
      'Zlib',
      'MIT/Apache-2.0',
      'Apache-2.0 / MIT',
      '(MIT OR Apache-2.0) AND Unicode-3.0',
      'BSD-3-Clause AND MIT',
      'Apache-2.0 WITH LLVM-exception',
    ])
      expect(permissive(l), l).toBe(true);
  });

  it('allows an unlisted license only when there is a listed choice', () => {
    expect(permissive('MIT OR GPL-3.0')).toBe(true);
    expect(permissive('(MIT AND Unicode-3.0) OR LGPL-2.1-or-later')).toBe(true);
    expect(permissive('Apache-2.0/LGPL-2.1')).toBe(true);
  });

  it('refuses copyleft, unknown, unlicensed and malformed', () => {
    for (const l of [
      'GPL-3.0-only',
      'LGPL-2.1',
      'AGPL-3.0',
      'MIT AND GPL-2.0',
      'GPL-2.0 OR LGPL-3.0',
      'EPL-2.0',
      'CDDL-1.0',
      'UNLICENSED',
      'SEE LICENSE IN LICENSE.md',
      'MIT AND',
      '(MIT',
      '',
      null,
    ])
      expect(permissive(l), String(l)).toBe(false);
  });
});
