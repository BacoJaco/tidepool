// Per-user cosmetic choices, stored in `profiles.theme` (jsonb). Both partners can read them, so
// each person's scene shows the other's choices too.
import { isAccessoryId, type AccessoryId } from './accessories.ts';
import { MAX_SAVED, parseDesign, parseSaved, type AvatarDesign, type SavedLook } from './avatar.ts';

/** Panel colours: follow the time of day where you are, or stay light or dark. */
export type UiMode = 'auto' | 'light' | 'dark';

export interface ProfileTheme {
  /** The fish leaves the tidepool and rolls around the beach in a water ball. Off by default. */
  readonly fishBall: boolean;
  readonly ui: UiMode;
  /** Bubbles drift up through the water on your screen. */
  readonly bubbles: boolean;
  /** What your character wears, if anything. */
  readonly accessory: AccessoryId | null;
  /** Your colours and painted pixels, if you changed your character. */
  readonly avatar: AvatarDesign | null;
  /** Up to five looks you kept, by slot; empty slots are null. */
  readonly saved: readonly (SavedLook | null)[];
}

export const DEFAULT_THEME: ProfileTheme = {
  fishBall: false,
  ui: 'auto',
  bubbles: true,
  accessory: null,
  avatar: null,
  saved: Array.from({ length: MAX_SAVED }, () => null),
};

/** Read a stored theme defensively: unknown keys are dropped and bad values fall back to defaults. */
export function parseTheme(raw: unknown): ProfileTheme {
  const o = (raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<
    string,
    unknown
  >;
  const ui = o['ui'];
  return {
    fishBall: o['fishBall'] === true,
    ui: ui === 'light' || ui === 'dark' ? ui : 'auto',
    bubbles: o['bubbles'] !== false,
    accessory: isAccessoryId(o['accessory']) ? o['accessory'] : null,
    avatar: parseDesign(o['avatar']),
    saved: parseSaved(o['saved']),
  };
}
