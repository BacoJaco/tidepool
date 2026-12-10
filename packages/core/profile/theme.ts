// Per-user cosmetic choices, stored in `profiles.theme` (jsonb). Both partners can read them, so
// each person's scene shows the other's choices too.

export interface ProfileTheme {
  /** The fish leaves the tidepool and rolls around the beach in a water ball. Off by default. */
  readonly fishBall: boolean;
}

export const DEFAULT_THEME: ProfileTheme = { fishBall: false };

/** Read a stored theme defensively: unknown keys are dropped and bad values fall back to defaults. */
export function parseTheme(raw: unknown): ProfileTheme {
  const o = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return { fishBall: (o as Record<string, unknown>)['fishBall'] === true };
}
