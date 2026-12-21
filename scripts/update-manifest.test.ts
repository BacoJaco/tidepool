import { describe, expect, it } from 'vitest';
import { keyId, manifest } from './update-manifest.mjs';

/** A minisign file as Tauri stores it: base64 of a comment line and a base64 body. */
const wrap = (id: number) => {
  const body = Buffer.concat([Buffer.from('Ed'), Buffer.alloc(8, id), Buffer.alloc(32)]);
  return Buffer.from(`untrusted comment: test\n${body.toString('base64')}\n`).toString('base64');
};
const input = {
  file: 'Tidepool_0.2.0_x64-setup.exe',
  tag: 'v0.2.0',
  signature: wrap(7),
  pubkey: wrap(7),
  date: '2026-12-21T00:00:00Z',
};

describe('update manifest', () => {
  it('points installed copies at the release file', () => {
    expect(manifest(input)).toEqual({
      version: '0.2.0',
      pub_date: input.date,
      platforms: {
        'windows-x86_64': {
          signature: input.signature,
          url: 'https://github.com/BacoJaco/tidepool/releases/download/v0.2.0/Tidepool_0.2.0_x64-setup.exe',
        },
      },
    });
  });

  it('refuses a missing key, another key, and junk', () => {
    expect(() => manifest({ ...input, pubkey: '' })).toThrow('empty');
    expect(() => manifest({ ...input, signature: wrap(8) })).toThrow("doesn't match");
    expect(() => keyId('junk')).toThrow('not a minisign');
  });
});
