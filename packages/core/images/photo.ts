// The photo pipeline (§7.2): decode (respecting the camera's rotation), shrink to 2048 px on the
// long edge plus a 480 px thumbnail, and re-encode as JPEG. Redrawing through a canvas drops all
// EXIF/GPS metadata; `stripMetadata` removes the block Safari writes into every JPEG it makes, and
// `hasExif` double-checks before anything is uploaded.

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

/** Size that fits inside `edge` × `edge`, keeping the shape; never enlarges. */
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

/** The JPEG without its APP1 (EXIF, XMP) and APP13 (IPTC) blocks. Picture data is untouched. */
export function stripMetadata(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes; // not a JPEG
  const keep = [bytes.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1]!;
    if (marker === 0xda || marker === 0xd9) break; // the picture starts here
    const end = i + 2 + ((bytes[i + 2]! << 8) | bytes[i + 3]!);
    if (marker !== 0xe1 && marker !== 0xed) keep.push(bytes.subarray(i, end));
    i = end;
  }
  keep.push(bytes.subarray(i));
  const out = new Uint8Array(keep.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of keep) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** True for HEIC/HEIF, the iPhone camera's format, going by the contents and not the name. */
export function isHeic(head: Uint8Array): boolean {
  const text = String.fromCharCode(...head.subarray(4, 12));
  return /^ftyp(hei[cmsx]|hev[cmsx]|mif1|msf1)$/.test(text);
}

/** What the pipeline needs from the platform; tests pass fakes. */
export interface PhotoCodec {
  decode(file: Blob): Promise<{ width: number; height: number; source: unknown; close(): void }>;
  encode(source: unknown, width: number, height: number, quality: number): Promise<Blob>;
}

/**
 * Decode through an <img>, which on iPhone reads formats createImageBitmap may refuse (HEIC).
 * The browser applies the camera's rotation.
 */
async function decodeWithImage(file: Blob): ReturnType<PhotoCodec['decode']> {
  const heic = isHeic(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
  const url = URL.createObjectURL(heic ? new Blob([file], { type: 'image/heic' }) : file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      source: img,
      close: () => URL.revokeObjectURL(url),
    };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

/** The browser codec: createImageBitmap + (Offscreen)canvas → JPEG. */
export const browserCodec: PhotoCodec = {
  async decode(file) {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      return decodeWithImage(file);
    }
    return {
      width: bitmap.width,
      height: bitmap.height,
      source: bitmap,
      close: () => bitmap.close(),
    };
  },
  async encode(source, width, height, quality) {
    const bitmap = source as ImageBitmap | HTMLImageElement;
    if (typeof OffscreenCanvas !== 'undefined') {
      const canvas = new OffscreenCanvas(width, height);
      const g = canvas.getContext('2d');
      if (!g) throw new PhotoError('unsupported');
      g.imageSmoothingQuality = 'high';
      g.drawImage(bitmap, 0, 0, width, height);
      try {
        return await canvas.convertToBlob({ type: 'image/jpeg', quality });
      } catch {
        // Some Safari versions can't save from an OffscreenCanvas; a page canvas works there.
      }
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
    // HEIC on Windows, a PDF, a broken file…
    throw new PhotoError('unsupported');
  }
  try {
    const big = fitWithin(img.width, img.height, FULL_EDGE);
    const small = fitWithin(img.width, img.height, THUMB_EDGE);
    const clean = async (made: Promise<Blob>) => {
      const bytes = stripMetadata(new Uint8Array(await (await made).arrayBuffer()));
      if (hasExif(bytes)) throw new PhotoError('metadata');
      return new Blob([bytes], { type: 'image/jpeg' });
    };
    const [full, thumb] = await Promise.all([
      clean(codec.encode(img.source, big.width, big.height, 0.85)),
      clean(codec.encode(img.source, small.width, small.height, 0.8)),
    ]);
    return { full, thumb, width: big.width, height: big.height };
  } finally {
    img.close();
  }
}
