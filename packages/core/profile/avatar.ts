// Your own take on your character: new colours for its parts, and pixels painted on top. You can
// keep up to five looks (with what they wear) and switch between them. Stored in
// `profiles.theme`, so your partner sees your character the way you made it.
import { isAccessoryId, type AccessoryId } from './accessories.ts';

export type CharacterKind = 'fish' | 'turtle';
export type AvatarPart = 'body' | 'shell' | 'skin';

/** The parts each character can recolour, main colour first. */
export const AVATAR_PARTS: Record<CharacterKind, readonly AvatarPart[]> = {
  fish: ['body'],
  turtle: ['shell', 'skin'],
};

export const DEFAULT_COLOURS: Record<AvatarPart, string> = {
  body: '#e0709a',
  shell: '#6c54c8',
  skin: '#58b086',
};

/** The largest sprite (the turtle) is 28×20; painted pixels must land inside it. */
export const PAINT_W = 28;
export const PAINT_H = 20;
export const MAX_SAVED = 5;

export interface AvatarDesign {
  /** Which character it was made for. Paint only fits that character's shape. */
  readonly kind: CharacterKind;
  readonly colours: Partial<Record<AvatarPart, string>>;
  /** Painted pixels, keyed `"x,y"` on the character's first frame, facing right. */
  readonly paint: Readonly<Record<string, string>>;
}

export interface SavedLook extends AvatarDesign {
  readonly accessory: AccessoryId | null;
}

const HEX = /^#[0-9a-f]{6}$/;
const KEY = /^(\d{1,2}),(\d{1,2})$/;

export const isColour = (v: unknown): v is string => typeof v === 'string' && HEX.test(v);
export const isKind = (v: unknown): v is CharacterKind => v === 'fish' || v === 'turtle';

/** `"x,y"` for a pixel, or null when it's off the canvas. */
export function paintKey(x: number, y: number): string | null {
  const ok = (v: number, max: number) => Number.isInteger(v) && v >= 0 && v < max;
  return ok(x, PAINT_W) && ok(y, PAINT_H) ? `${x},${y}` : null;
}

const obj = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Read a stored design defensively; anything malformed is dropped rather than drawn. */
export function parseDesign(raw: unknown): AvatarDesign | null {
  const o = obj(raw);
  if (!o || !isKind(o['kind'])) return null;
  const kind = o['kind'];
  const colours: Partial<Record<AvatarPart, string>> = {};
  const c = obj(o['colours']) ?? {};
  for (const part of AVATAR_PARTS[kind]) {
    const v = typeof c[part] === 'string' ? c[part].toLowerCase() : null;
    if (isColour(v)) colours[part] = v;
  }
  const paint: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(o['paint']) ?? {})) {
    const m = KEY.exec(k);
    const col = typeof v === 'string' ? v.toLowerCase() : null;
    if (!m || !isColour(col)) continue;
    const key = paintKey(Number(m[1]), Number(m[2]));
    if (key) paint[key] = col;
  }
  return { kind, colours, paint };
}

export function parseSaved(raw: unknown): (SavedLook | null)[] {
  const list = Array.isArray(raw) ? raw : [];
  return Array.from({ length: MAX_SAVED }, (_, i) => {
    const d = parseDesign(list[i]);
    if (!d) return null;
    const a = obj(list[i])?.['accessory'];
    return { ...d, accessory: isAccessoryId(a) ? a : null };
  });
}

/** True when a design changes nothing, so it can be stored as no design at all. */
export function isPlain(d: AvatarDesign): boolean {
  return (
    Object.keys(d.paint).length === 0 &&
    AVATAR_PARTS[d.kind].every((p) => (d.colours[p] ?? DEFAULT_COLOURS[p]) === DEFAULT_COLOURS[p])
  );
}

/** A part's colour in a design, or the character's own. */
export function colourOf(d: AvatarDesign | null | undefined, part: AvatarPart): string {
  return d?.colours[part] ?? DEFAULT_COLOURS[part];
}
