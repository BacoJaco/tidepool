import { describe, expect, it } from 'vitest';
import type { DataSource } from '../datasource/types.ts';
import { err, ok } from '../errors/index.ts';
import { buildExport } from './export.ts';

const ME = 'u-me';
const PARTNER = 'u-partner';

function stub(over: Partial<DataSource> = {}): DataSource {
  return {
    listProfiles: async () =>
      ok([
        { userId: ME, displayName: 'Fish' },
        { userId: PARTNER, displayName: 'Tur tle!' },
      ]),
    getSpace: async () => ok({ id: 's1' }),
    listHistory: async () => ok([{ day: '2026-12-01', answers: [] }]),
    listSnapshots: async () =>
      ok([
        {
          id: 'n1',
          day: '2026-12-01',
          createdBy: PARTNER,
          storagePath: 'a.jpg',
          thumbPath: 'a_t.jpg',
        },
      ]),
    listScrapbook: async () =>
      ok([
        {
          id: 'abcdef123456',
          happenedOn: '2026-11-30',
          title: 'Beach day',
          photos: [{ id: 'p1', storagePath: 'b.jpg', thumbPath: 'b_t.jpg' }],
        },
      ]),
    listBucket: async () => ok([]),
    listEvents: async () => ok([]),
    signPhotoUrls: async (_b: string, paths: readonly string[]) =>
      ok(Object.fromEntries(paths.map((p) => [p, `https://files/${p}`]))),
    ...over,
  } as unknown as DataSource;
}

const fetchFn = (async (url: string) =>
  new Response(new Uint8Array([1, 2, 3, url.length]))) as unknown as typeof fetch;

/** File names in a stored (uncompressed) ZIP, read from its central directory. */
async function names(blob: Blob): Promise<string[]> {
  const b = new Uint8Array(await blob.arrayBuffer());
  const v = new DataView(b.buffer);
  const out: string[] = [];
  for (let i = 0; i + 46 <= b.length; i++) {
    if (v.getUint32(i, true) !== 0x02014b50) continue;
    const n = v.getUint16(i + 28, true);
    out.push(new TextDecoder().decode(b.slice(i + 46, i + 46 + n)));
  }
  return out;
}

describe('buildExport', () => {
  it('packs the data and every original photo, without storage paths', async () => {
    const progress: number[] = [];
    const res = await buildExport(stub(), ME, {
      fetchFn,
      now: new Date(2026, 11, 14, 21, 0),
      onProgress: (p) => progress.push(p.done),
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.name).toBe('tidepool-export-2026-12-14.zip');
    expect(await names(res.value.blob)).toEqual([
      'README.txt',
      'data.json',
      'photos/snapshots/2026-12-01_Tur-tle.jpg',
      'photos/scrapbook/2026-11-30_Beach-day_abcdef12_1.jpg',
    ]);
    const text = await res.value.blob.text();
    expect(text).not.toContain('storagePath');
    expect(progress).toEqual([0, 1, 2]);
  });

  it('fails cleanly when the server does', async () => {
    const res = await buildExport(stub({ listBucket: async () => err('server') }), ME, { fetchFn });
    expect(!res.ok && res.error.code).toBe('server');
  });
});
