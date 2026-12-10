// Theme helpers. Colours live in look/look.ts and follow the time of day; this maps people to
// their character.

export type ThemeName = 'fish' | 'turtle';

/** Map an avatar to its character. Unknown or missing avatars use turtle. */
export function themeForAvatar(avatarId: string | null | undefined): ThemeName {
  return avatarId === 'fish' ? 'fish' : 'turtle';
}

export const AVATAR_EMOJI: Record<string, string> = { fish: '🐟', turtle: '🐢' };
