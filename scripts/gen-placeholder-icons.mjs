// Phase-0 placeholder app icons so Tauri can compile. Replaced by scripts/gen-icons.ts (phase 10, §13.5).
// Draws an original 16x16 pixel "tidepool" (water ring + bubble), nearest-neighbour upscaled.
// Usage: node scripts/gen-placeholder-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const OUT = new URL('../apps/desktop/src-tauri/icons/', import.meta.url);
mkdirSync(OUT, { recursive: true });

// palette: 0 transparent, 1 navy, 2 amethyst, 3 blush, 4 lavender-silver
const P = [
  [0, 0, 0, 0],
  [0x18, 0x1c, 0x33, 255],
  [0xa9, 0x8b, 0xff, 255],
  [0xf4, 0xa6, 0xc0, 255],
  [0xc9, 0xc3, 0xe6, 255],
];
const ART = [
  '................',
  '.....222222.....',
  '...2211111122...',
  '..211111111112..',
  '..211111144112..',
  '.21111111441112.',
  '.21111111111112.',
  '.21113311111112.',
  '.21113311111112.',
  '.21111111111112.',
  '.21111111111112.',
  '..211111111112..',
  '..211111111112..',
  '...2211111122...',
  '.....222222.....',
  '................',
];

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size) {
  const scale = size / 16;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const idx = Number(ART[Math.floor(y / scale)][Math.floor(x / scale)].replace('.', '0'));
      P[idx].forEach((v, i) => (raw[y * (size * 4 + 1) + 1 + x * 4 + i] = v));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
function ico(sizes) {
  const imgs = sizes.map(png);
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = 6 + 16 * sizes.length;
  const dir = sizes.map((s, i) => {
    const e = Buffer.alloc(16);
    e[0] = s >= 256 ? 0 : s;
    e[1] = s >= 256 ? 0 : s;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(imgs[i].length, 8);
    e.writeUInt32LE(offset, 12);
    offset += imgs[i].length;
    return e;
  });
  return Buffer.concat([header, ...dir, ...imgs]);
}

writeFileSync(new URL('32x32.png', OUT), png(32));
writeFileSync(new URL('128x128.png', OUT), png(128));
writeFileSync(new URL('128x128@2x.png', OUT), png(256));
writeFileSync(new URL('icon.png', OUT), png(512));
writeFileSync(new URL('icon.ico', OUT), ico([16, 24, 32, 48, 64, 256]));
console.log('placeholder icons written');
