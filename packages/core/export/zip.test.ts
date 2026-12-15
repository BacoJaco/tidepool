import { describe, expect, it } from 'vitest';
import { crc32, zip } from './zip.ts';

const enc = new TextEncoder();

/** Read a stored ZIP back through its central directory, checking each entry's CRC. */
async function unzip(blob: Blob): Promise<Record<string, Uint8Array>> {
  const b = new Uint8Array(await blob.arrayBuffer());
  const v = new DataView(b.buffer);
  const end = b.length - 22;
  expect(v.getUint32(end, true)).toBe(0x06054b50);
  const count = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true);
  const out: Record<string, Uint8Array> = {};
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(at, true)).toBe(0x02014b50);
    const crc = v.getUint32(at + 16, true);
    const size = v.getUint32(at + 20, true);
    const nameLen = v.getUint16(at + 28, true);
    const local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(b.slice(at + 46, at + 46 + nameLen));
    expect(v.getUint32(local, true)).toBe(0x04034b50);
    const start = local + 30 + v.getUint16(local + 26, true);
    const data = b.slice(start, start + size);
    expect(crc32(data)).toBe(crc);
    out[name] = data;
    at += 46 + nameLen;
  }
  return out;
}

describe('zip', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(enc.encode('123456789'))).toBe(0xcbf43926);
  });

  it('writes an archive that reads back intact, with UTF-8 names', async () => {
    const files = [
      { name: 'data.json', data: enc.encode('{"a":1}') },
      { name: 'photos/été.jpg', data: new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x01]) },
      { name: 'empty.txt', data: new Uint8Array() },
    ];
    const read = await unzip(zip(files));
    expect(Object.keys(read)).toEqual(['data.json', 'photos/été.jpg', 'empty.txt']);
    for (const f of files) expect(read[f.name]).toEqual(f.data);
  });
});
