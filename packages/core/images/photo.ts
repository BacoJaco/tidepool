// The photo pipeline (§7.2): decode (respecting the camera's rotation), shrink to 2048 px on the
// long edge plus a 480 px thumbnail, and re-encode as JPEG. Redrawing through a canvas drops all
// EXIF/GPS metadata; \`hasExif\` double-checks before anything is uploaded.

export const MAX_INPUT_BYTES = 25 * 1024 * 1024;
export const FULL_EDGE = 2048;
export const THUMB_EDGE = 480;

export interface PreparedPhoto {
  readonly full: Blob;
  readonly thumb: Blob;
  readonly width: number;
  readonly height: number;
}

export type PhotoProblem = 'too_big' | 'unsupported' | 'metadata';

export class PhotoError extends Error {
  constructor(readonly problem: PhotoProblem) {
    super(problem);
  }
}

/** Size that fits inside \`edge\` × \`edge\`, keeping the shape; never enlarges. */
export function fitWithin(w: number, h: number, edge: number): { width: number; height: number } {
  const scale = Math.min(1, edge / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

/**
 * True if the JPEG carries an EXIF block (APP1 "Exif"). Walks the header segments up to the
 * image data, so it finds EXIF wherever the camera put it.
 */
export function hasExif(bytes: Uint8Array): boolean {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return false; // not a JPEG
  let i = 2;
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff) return false;
    const marker = bytes[i + 1]!;
    if (marker === 0xda || marker === 0xd9) return false; // start of scan / end: no more headers
    const len = (bytes[i + 2]! << 8) | bytes[i + 3]!;
    if (
      marker === 0xe1 &&
      bytes[i + 4] === 0x45 && // E
      bytes[i + 5] === 0x78 && // x
      bytes[i + 6] === 0x69 && // i
      bytes[i + 7] === 0x66 // f
    )
      return true;
    i += 2 + len;
  }
  return false;
}

/** What the pipeline needs from the platform; tests pass fakes. */
export interface PhotoCodec {
  decode(file: Blob): Promise<{ width: number; height: number; source: unknown; close(): void }>;
  encode(source: unknown, width: number, height: number, quality: number): Promise<Blob>;
}

/** The browser codec: createImageBitmap + (Offscreen)canvas → JPEG. */
export const browserCodec: PhotoCodec = {
  async decode(file) {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return {
      width: bitmap.width,
      height: bitmap.height,
      source: bitmap,
      close: () => bitmap.close(),
    };
  },
  async encode(source, width, height, quality) {
    const bitmap = source as ImageBitmap;
    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(width, height);
      const g = canvas.getContext('2d');
      if (!g) throw new PhotoError('unsupported');
      g.imageSmoothingQuality = 'high';
      g.drawImage(bitmap, 0, 0, width, height);
      return canvas.convertToBlob({ type: 'image/jpeg', quality });
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext('2d');
    if (!g) throw new PhotoError('unsupported');
    g.imageSmoothingQuality = 'high';
    g.drawImage(bitmap, 0, 0, width, height);
    return new Promise((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new PhotoError('unsupported'))),
        'image/jpeg',
        quality,
      ),
    );
  },
};

/** Turn a picked file into an upload-ready photo and thumbnail, or throw a PhotoError. */
export async function preparePhoto(
  file: Blob,
  codec: PhotoCodec = browserCodec,
): Promise<PreparedPhoto> {
  if (file.size > MAX_INPUT_BYTES) throw new PhotoError('too_big');
  let img: Awaited<ReturnType<PhotoCodec['decode']>>;
  try {
    img = await codec.decode(file);
  } catch {
    // HEIC on desktop, a PDF, a broken file…
    throw new PhotoError('unsupported');
  }
  try {
    const big = fitWithin(img.width, img.height, FULL_EDGE);
    const small = fitWithin(img.width, img.height, THUMB_EDGE);
    const [full, thumb] = await Promise.all([
      codec.encode(img.source, big.width, big.height, 0.85),
      codec.encode(img.source, small.width, small.height, 0.8),
    ]);
    for (const b of [full, thumb])
      if (hasExif(new Uint8Array(await b.arrayBuffer()))) throw new PhotoError('metadata');
    return { full, thumb, width: big.width, height: big.height };
  } finally {
    img.close();
  }
}
