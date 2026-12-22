// The rainbow of actions over your character, drawn pixel by pixel like the frames and icons.

/** Size in art pixels. The rainbow's middle is just below the bottom edge, so its feet are flat. */
export const ARCH_W = 76;
export const ARCH_H = 36;

const CX = 38;
const CY = 38;
const INNER = 17;
const OUTER = 38;
/** Where the three parts meet, in degrees: 180 is left, 270 is straight up. */
const EDGES = [180, 243, 297, 360] as const;

const angle = (x: number, y: number) =>
  ((Math.atan2(y + 0.5 - CY, x + 0.5 - CX) * 180) / Math.PI + 360) % 360;
const radius = (x: number, y: number) => Math.hypot(x + 0.5 - CX, y + 0.5 - CY);

function inside(x: number, y: number): boolean {
  if (y < 0 || y >= ARCH_H) return false;
  const r = radius(x, y);
  // The feet's corners are nicked, like the frames' corners.
  const nick = y === ARCH_H - 1 ? 1 : 0;
  return r >= INNER + nick && r <= OUTER - nick;
}

export interface ArchPart {
  readonly fill: string;
  /** The part's clickable shape, as a CSS clip-path. */
  readonly clip: string;
  /** The middle of its icon, in art pixels. */
  readonly x: number;
  readonly y: number;
}

function build() {
  const fills = ['', '', ''];
  let line = '';
  let light = '';
  let shade = '';
  let rule = '';
  for (let y = 0; y < ARCH_H; y++)
    for (let x = 0; x < ARCH_W; x++) {
      if (!inside(x, y)) continue;
      const px = `M${x} ${y}h1v1h-1z`;
      const a = angle(x, y);
      const part = a < EDGES[1] ? 0 : a < EDGES[2] ? 1 : 2;
      fills[part] += px;
      const near = (e: number) =>
        Math.abs(Math.sin(((a - e) * Math.PI) / 180)) * radius(x, y) < 0.7;
      if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1))
        line += px;
      else if (!inside(x, y - 2)) light += px;
      else if (!inside(x, y + 2)) shade += px;
      else if (near(EDGES[1]) || near(EDGES[2])) rule += px;
    }

  const point = (r: number, deg: number) => {
    const q = (deg * Math.PI) / 180;
    return [CX + Math.cos(q) * r, CY + Math.sin(q) * r] as const;
  };
  const parts = fills.map((fill, i): ArchPart => {
    const from = EDGES[i]!;
    const to = EDGES[i + 1]!;
    const steps = Array.from({ length: 9 }, (_, k) => from + ((to - from) * k) / 8);
    const outline = [
      ...steps.map((d) => point(OUTER, d)),
      ...steps.reverse().map((d) => point(INNER, d)),
    ];
    const css = outline
      .map(([x, y]) => `${((x / ARCH_W) * 100).toFixed(1)}% ${((y / ARCH_H) * 100).toFixed(1)}%`)
      .join(',');
    // The feet are cut short, so their icons sit a little higher than halfway round.
    const [x, y] = point((INNER + OUTER) / 2, [215.5, 270, 324.5][i]!);
    return { fill, clip: `polygon(${css})`, x: Math.round(x), y: Math.round(y) };
  });
  return { parts, line, light, shade, rule };
}

export const ARCH = build();
