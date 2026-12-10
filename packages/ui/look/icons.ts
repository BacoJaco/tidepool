// Pixel icons on a 12×12 grid, drawn as one SVG path each.

const ICONS = {
  home: [
    '....xxxx....',
    '..xx....xx..',
    '.x...xx...x.',
    'x...xxxx...x',
    'x...xxxx...x',
    '.x...xx...x.',
    '..xx....xx..',
    '....xxxx....',
  ],
  today: [
    '.....x.....',
    '.x...x...x.',
    '..x.....x..',
    '....xxx....',
    '...xxxxx...',
    'xx.xxxxx.xx',
    '...xxxxx...',
    '....xxx....',
    '..x.....x..',
    '.x...x...x.',
    '.....x.....',
  ],
  settings: [
    '.....xx.....',
    '..x.xxxx.x..',
    '.xxxxxxxxxx.',
    '..xxx..xxx..',
    '.xxx....xxx.',
    'xxx......xxx',
    'xxx......xxx',
    '.xxx....xxx.',
    '..xxx..xxx..',
    '.xxxxxxxxxx.',
    '..x.xxxx.x..',
    '.....xx.....',
  ],
  heart: [
    '..xx...xx..',
    '.xxxx.xxxx.',
    'xxxxxxxxxxx',
    'xxxxxxxxxxx',
    '.xxxxxxxxx.',
    '..xxxxxxx..',
    '...xxxxx...',
    '....xxx....',
    '.....x.....',
  ],
  snap: [
    '....xxxx....',
    '.xxxxxxxxxx.',
    'x..........x',
    'x...xxxx...x',
    'x..x....x..x',
    'x..x....x..x',
    'x...xxxx...x',
    'x..........x',
    '.xxxxxxxxxx.',
  ],
  question: [
    '.xxxxxxxxxx.',
    'x..........x',
    'x....xx....x',
    'x...x..x...x',
    'x......x...x',
    'x.....x....x',
    'x..........x',
    'x.....x....x',
    '.xxx.xxxxxx.',
    '...xx.......',
    '...x........',
  ],
  add: [
    '.....xx.....',
    '.....xx.....',
    '.....xx.....',
    '.....xx.....',
    'xxxxxxxxxxxx',
    'xxxxxxxxxxxx',
    '.....xx.....',
    '.....xx.....',
    '.....xx.....',
    '.....xx.....',
  ],
  close: [
    'x.......x',
    'xx.....xx',
    '.xx...xx.',
    '..xx.xx..',
    '...xxx...',
    '..xx.xx..',
    '.xx...xx.',
    'xx.....xx',
    'x.......x',
  ],
  shell: [
    '...xxxxx...',
    '.xx.x.x.xx.',
    'x..x.x.x..x',
    'x.x..x..x.x',
    'xx...x...xx',
    '.xx..x..xx.',
    '...xxxxx...',
    '....x.x...',
  ],
} as const;

export type IconName = keyof typeof ICONS;

/** The icon as an SVG path in a 12×12 box, centred. */
export function iconPath(name: IconName): string {
  const rows = ICONS[name];
  const oy = Math.floor((12 - rows.length) / 2);
  const ox = Math.floor((12 - (rows[0]?.length ?? 0)) / 2);
  let d = '';
  rows.forEach((r, y) =>
    [...r].forEach((c, x) => {
      if (c === 'x') d += `M${x + ox} ${y + oy}h1v1h-1z`;
    }),
  );
  return d;
}
