// The app icon, drawn in code: a little tide pool seen from above (a ring of rocks, water, a
// heart in the middle). Original art (§13.5). Small sizes are drawn natively so every pixel is
// placed on purpose; large ones are whole-number enlargements of the 32 px drawing.
//
// Writes the desktop icons (Tauri: PNGs and a multi-size .ico; the tray uses 32x32.png) and the
// phone icons (maskable 192/512, Apple touch icon, favicon, notification badge).
//
// Usage: node scripts/gen-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const DESKTOP = new URL('../apps/desktop/src-tauri/icons/', import.meta.url);
const PHONE = new URL('../apps/phone/public/icons/', import.meta.url);
mkdirSync(DESKTOP, { recursive: true });
mkdirSync(PHONE, { recursive: true });

const hex = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
  255,
];
const C = {
  clear: [0, 0, 0, 0],
  rockLight: hex('#a79fc4'),
  rock: hex('#6f6890'),
  rockDark: hex('#403a5c'),
  waterLight: hex('#45bdd3'),
  water: hex('#2a92ae'),
  waterDeep: hex('#1b6684'),
  glint: hex('#d2f5fa'),
  heart: hex('#f6a5c0'),
  heartLine: hex('#c4507c'),
  heartShine: hex('#ffe3ec'),
  bg: hex('#0f1222'),
  white: [255, 255, 255, 255],
};

const HEARTS = {
  16: ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'],
  24: [
    '.XX...XX.',
    'XXXX.XXXX',
    'XXXXXXXXX',
    'XXXXXXXXX',
    '.XXXXXXX.',
    '..XXXXX..',
    '...XXX...',
    '....X....',
  ],
  32: [
    '.XXX...XXX.',
    'XXXXX.XXXXX',
    'XXXXXXXXXXX',
    'XXXXXXXXXXX',
    'XXXXXXXXXXX',
    '.XXXXXXXXX.',
    '..XXXXXXX..',
    '...XXXXX...',
    '....XXX....',
    '.....X.....',
  ],
};

/** A size×size grid of RGBA colours. */
function draw(n) {
  const px = Array.from({ length: n }, () => Array.from({ length: n }, () => C.clear));
  const c = (n - 1) / 2;
  const half = n / 2;
  // The heart is hand-placed per size (a formula loses the two lobes at these sizes).
  const art = HEARTS[n] ?? HEARTS[24].flatMap((r) => [r, r]).map((r) => r.replace(/./g, '$&$&'));
  const hx = Math.round(c - (art[0].length - 1) / 2);
  const hy = Math.round(c - (art.length - 1) / 2 + n * 0.04);
  const inHeart = (x, y) => art[y - hy]?.[x - hx] === 'X';
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dx = x - c;
      const dy = y - c;
      const d = Math.hypot(dx, dy) / half;
      const a = Math.atan2(dy, dx);
      // Lumpy rocks: the inner and outer edges wobble at different rates.
      const inner = 0.8 + 0.04 * Math.sin(7 * a + 1.3);
      const outer = 0.97 + 0.03 * Math.sin(5 * a + 0.4);
      if (d > outer) continue;
      if (d >= inner) {
        // Lit from the top left.
        const lit = Math.cos(a + (3 * Math.PI) / 4);
        px[y][x] = lit > 0.35 ? C.rockLight : lit < -0.35 ? C.rockDark : C.rock;
        continue;
      }
      const t = (x + y) / (2 * (n - 1));
      px[y][x] = t < 0.36 ? C.waterLight : t < 0.6 ? C.water : C.waterDeep;
    }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (inHeart(x, y)) px[y][x] = C.heart;
  // Outline the heart where it meets water (only where there's room for it).
  if (n >= 24) {
    const fill = px.map((row) => row.slice());
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        if (fill[y][x] === C.heart) continue;
        const near = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([ox, oy]) => fill[y + oy]?.[x + ox] === C.heart);
        if (near && fill[y][x] !== C.clear) px[y][x] = C.heartLine;
      }
  }
  // A glint on the water, top left, and a shine on the heart (only on what's underneath).
  const gs = Math.max(1, Math.round(n / 16));
  const gx = Math.round(n * 0.24);
  const gy = Math.round(n * 0.3);
  for (let y = gy; y < gy + gs; y++)
    for (let x = gx; x < gx + gs * 2; x++) if (px[y][x] === C.waterLight) px[y][x] = C.glint;
  if (n >= 24) {
    const sx = hx + Math.round(art[0].length * 0.2);
    const sy = hy + Math.round(art.length * 0.2);
    for (let y = sy; y < sy + gs; y++)
      for (let x = sx; x < sx + gs; x++) if (px[y][x] === C.heart) px[y][x] = C.heartShine;
  }
  return px;
}

/** Enlarge by a whole number (nearest neighbour). */
function scale(px, k) {
  return Array.from({ length: px.length * k }, (_, y) =>
    Array.from({ length: px.length * k }, (_, x) => px[Math.floor(y / k)][Math.floor(x / k)]),
  );
}

/** Put `px` in the middle of a size×size square of `bg`. */
function onSquare(px, size, bg) {
  const off = Math.floor((size - px.length) / 2);
  return Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (_, x) => {
      const p = px[y - off]?.[x - off];
      return p && p[3] > 0 ? p : bg;
    }),
  );
}

/** A white heart on transparent, for Android's monochrome notification badge. */
function badge(n) {
  const px = draw(n).map((row) =>
    row.map((p) => (p === C.heart || p === C.heartLine ? C.white : C.clear)),
  );
  return px;
}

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
function png(px) {
  const h = px.length;
  const w = px[0].length;
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      px[y][x].forEach((v, i) => (raw[y * (w * 4 + 1) + 1 + x * 4 + i] = v));
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const dir = images.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size;
    e[1] = size >= 256 ? 0 : size;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...dir, ...images.map((i) => i.data)]);
}

const at = (n) => (n <= 48 ? draw(n) : scale(draw(32), n / 32));
const write = (dir, name, px) => writeFileSync(new URL(name, dir), png(px));

// Desktop (Tauri). The tray draws its states on top of 32x32.png.
write(DESKTOP, '32x32.png', at(32));
write(DESKTOP, '128x128.png', at(128));
write(DESKTOP, '128x128@2x.png', at(256));
write(DESKTOP, 'icon.png', at(512));
writeFileSync(
  new URL('icon.ico', DESKTOP),
  ico([16, 24, 32, 48, 64, 256].map((size) => ({ size, data: png(at(size)) }))),
);

// Phone. Maskable icons keep the art inside the middle 80% (the safe zone) on a full background.
write(PHONE, 'icon-192.png', onSquare(scale(draw(32), 4), 192, C.bg));
write(PHONE, 'icon-512.png', onSquare(scale(draw(32), 11), 512, C.bg));
write(PHONE, 'apple-touch-icon.png', onSquare(scale(draw(32), 4), 180, C.bg));
write(PHONE, 'favicon-32.png', draw(32));
write(PHONE, 'badge-96.png', scale(badge(32), 3));
console.log('icons written');
