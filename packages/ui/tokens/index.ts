// §13.4 theme tokens as data, so tests (e.g. the WCAG contrast check in phase 10) can read them.
export const themes = {
  fish: {
    '--bg': '#1A1016',
    '--surface-1': '#26171F',
    '--surface-2': '#311E28',
    '--accent': '#F4A6C0',
    '--accent-strong': '#E57CA2',
    '--metal': '#E6B7A0',
    '--text': '#F7EDF1',
    '--text-muted': '#BFA6B1',
  },
  turtle: {
    '--bg': '#0F1222',
    '--surface-1': '#181C33',
    '--surface-2': '#212645',
    '--accent': '#A98BFF',
    '--accent-strong': '#8A66FF',
    '--metal': '#C9C3E6',
    '--text': '#EEEDF7',
    '--text-muted': '#A9A8C4',
  },
} as const;

export type ThemeName = keyof typeof themes;

/** Map an avatar to the theme its owner's app uses. Unknown or missing avatars use turtle. */
export function themeForAvatar(avatarId: string | null | undefined): ThemeName {
  return avatarId === 'fish' ? 'fish' : 'turtle';
}

export const AVATAR_EMOJI: Record<string, string> = { fish: '🐟', turtle: '🐢' };
