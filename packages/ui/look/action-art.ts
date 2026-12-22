// The Action menu's pictures: outlined and shaded like the things on the beach, 13 pixels wide.

export const ACTION_ART = {
  heart: {
    colors: { o: '#6a1a34', w: '#ffffff', l: '#ffa8c0', m: '#ff6a92', d: '#d8406a' },
    rows: [
      '..ooo...ooo..',
      '.olllo.ommmo.',
      'olwwlmommmmdo',
      'olwlmmmmmmmdo',
      'ollmmmmmmmmdo',
      'ommmmmmmmmddo',
      '.ommmmmmmddo.',
      '..ommmmmddo..',
      '...ommmddo...',
      '....omddo....',
      '.....odo.....',
      '......o......',
    ],
  },
  kiss: {
    colors: { o: '#5c1220', w: '#ffd9d4', l: '#ff8a80', m: '#ea4352', d: '#b82a40' },
    rows: [
      '...ooo.ooo...',
      '..ollmommmo..',
      '.ollmmmmmmdo.',
      'olmmmmmmmmmdo',
      'omddddddddddo',
      '.ooooooooooo.',
      'omllwwlllmmdo',
      '.ommlllmmmdo.',
      '..ommmmmddo..',
      '...oddddoo...',
      '....oooo.....',
    ],
  },
  hit: {
    colors: { o: '#5a3312', w: '#fff3cf', l: '#ffdf94', m: '#f7b84a', d: '#cf8428' },
    rows: [
      '...oo.oo.oo..',
      '..owlowlowlo.',
      '..olmolmolmo.',
      '.oolmolmolmoo',
      'olomdomdomdmo',
      'olmoooooooomo',
      'olmllllmmommo',
      'ommmmmmmdommo',
      '.odddddddmmdo',
      '..ommmmmmmdo.',
      '..odmmmmddo..',
      '...ooooooo...',
    ],
  },
} as const;

export type ActionArt = keyof typeof ACTION_ART;

/** One path per colour, in a 13×12 box. */
export function artPaths(name: ActionArt): { color: string; d: string }[] {
  const { rows, colors } = ACTION_ART[name];
  const oy = Math.floor((12 - rows.length) / 2);
  return Object.entries(colors).map(([key, color]) => {
    let d = '';
    rows.forEach((row, y) =>
      [...row].forEach((c, x) => {
        if (c === key) d += `M${x} ${y + oy}h1v1h-1z`;
      }),
    );
    return { color, d };
  });
}
