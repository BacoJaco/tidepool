import { describe, expect, it } from 'vitest';
import {
  fitWithin,
  hasExif,
  isHeic,
  MAX_INPUT_BYTES,
  PhotoError,
  preparePhoto,
  stripMetadata,
  type PhotoCodec,
} from './photo.ts';

/** A minimal JPEG header: SOI, optional APP1 Exif with GPS-ish bytes, SOS, EOI. */
function jpeg(withExif: boolean): Uint8Array<ArrayBuffer> {
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const exifBody = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x47, 0x50, 0x53]; // "Exif\0\0GPS"
  const app1 = [0xff, 0xe1, 0x00, exifBody.length + 2, ...exifBody];
  return Uint8Array.from([
    0xff,
    0xd8,
    ...app0,
    ...(withExif ? app1 : []),
    0xff,
    0xda,
    0,
    2,
    0xff,
    0xd9,
  ]);
}

function codec(out: { w: number; h: number; encodeExif?: boolean; fail?: boolean }) {
  const sizes: [number, number, number][] = [];
  let closed = false;
  const c: PhotoCodec = {
    async decode() {
      if (out.fail) throw new Error('cannot decode');
      return { width: out.w, height: out.h, source: 'bitmap', close: () => (closed = true) };
    },
    async encode(_s, w, h, q) {
      sizes.push([w, h, q]);
      return new Blob([jpeg(out.encodeExif ?? false)], { type: 'image/jpeg' });
    },
  };
  return { c, sizes, closed: () => closed };
}

describe('photo pipeline', () => {
  it('finds EXIF wherever it sits in the header', () => {
    expect(hasExif(jpeg(true))).toBe(true);
    expect(hasExif(jpeg(false))).toBe(false);
    expect(hasExif(Uint8Array.from([0x89, 0x50]))).toBe(false);
  });

  it('fits inside the box without enlarging', () => {
    expect(fitWithin(4032, 3024, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(fitWithin(3024, 4032, 480)).toEqual({ width: 360, height: 480 });
    expect(fitWithin(800, 600, 2048)).toEqual({ width: 800, height: 600 });
  });

  it('re-encodes a camera photo (with GPS) into a clean full size and thumbnail', async () => {
    const { c, sizes, closed } = codec({ w: 4032, h: 3024 });
    const camera = new Blob([jpeg(true)], { type: 'image/jpeg' });
    const p = await preparePhoto(camera, c);
    expect(sizes).toEqual([
      [2048, 1536, 0.85],
      [480, 360, 0.8],
    ]);
    expect(hasExif(new Uint8Array(await p.full.arrayBuffer()))).toBe(false);
    expect(hasExif(new Uint8Array(await p.thumb.arrayBuffer()))).toBe(false);
    expect([p.width, p.height]).toEqual([2048, 1536]);
    expect(closed()).toBe(true);
  });

  it('refuses huge files and undecodable files', async () => {
    const huge = { size: MAX_INPUT_BYTES + 1 } as Blob;
    await expect(preparePhoto(huge, codec({ w: 1, h: 1 }).c)).rejects.toEqual(
      new PhotoError('too_big'),
    );
    await expect(
      preparePhoto(new Blob(['x']), codec({ w: 1, h: 1, fail: true }).c),
    ).rejects.toEqual(new PhotoError('unsupported'));
  });

  it('removes the EXIF block Safari writes into its own JPEGs', async () => {
    const p = await preparePhoto(new Blob(['x']), codec({ w: 10, h: 10, encodeExif: true }).c);
    for (const b of [p.full, p.thumb]) {
      expect(new Uint8Array(await b.arrayBuffer())).toEqual(jpeg(false));
      expect(b.type).toBe('image/jpeg');
    }
  });

  it('strips metadata and nothing else', () => {
    expect(stripMetadata(jpeg(true))).toEqual(jpeg(false));
    expect(stripMetadata(jpeg(false))).toEqual(jpeg(false));
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47]);
    expect(stripMetadata(png)).toEqual(png);
  });

  it('knows an iPhone HEIC by its contents', () => {
    const head = (s: string) => new TextEncoder().encode(`\0\0\0\x18${s}\0\0\0\0`);
    expect(isHeic(head('ftypheic'))).toBe(true);
    expect(isHeic(head('ftypmif1'))).toBe(true);
    expect(isHeic(head('ftypisom'))).toBe(false);
    expect(isHeic(jpeg(true))).toBe(false);
  });
});
