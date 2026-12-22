// The pixel look: solid paper panels with a dark outline, a highlight and a shadow, like the things
// on the beach. Cream paper by day, dark at night, and buttons in your character's colour.

import type { AvatarDesign } from '@tidepool/core';
import { ON_ACCENT } from '../scene/avatar.ts';
import { accentFor, type Kind } from '../scene/sprites.ts';
import type { Phase } from '../scene/time.ts';

export interface Paper {
  /** Panel fill. */
  readonly fill: string;
  /** Outline, highlight and shadow pixels of a frame. */
  readonly o: string;
  readonly hi: string;
  readonly sh: string;
  /** Text-field fill. */
  readonly fld: string;
  readonly ink: string;
  readonly soft: string;
  readonly rule: string;
  /** The colour behind everything. */
  readonly page: string;
  readonly light: boolean;
}

export const PAPER: Record<Phase, Paper> = {
  dawn: {
    fill: '#ffeee4',
    o: '#3a2630',
    hi: '#ffffff',
    sh: '#e8c4b8',
    fld: '#fffaf7',
    ink: '#3a2630',
    soft: '#6e4e56',
    rule: 'rgba(90,50,60,.25)',
    page: '#efd8d0',
    light: true,
  },
  day: {
    fill: '#fff3d6',
    o: '#3a2630',
    hi: '#ffffff',
    sh: '#e3c896',
    fld: '#fffcf3',
    ink: '#3a2630',
    soft: '#6b4d3c',
    rule: 'rgba(90,60,30,.25)',
    page: '#efdfba',
    light: true,
  },
  dusk: {
    fill: '#4a2c42',
    o: '#1a0c18',
    hi: '#7d4f62',
    sh: '#331c2e',
    fld: '#301a2b',
    ink: '#fff0e2',
    soft: '#dfc0b6',
    rule: 'rgba(255,220,210,.22)',
    page: '#2a1828',
    light: false,
  },
  night: {
    fill: '#262a4c',
    o: '#090a18',
    hi: '#4c5288',
    sh: '#181b36',
    fld: '#151831',
    ink: '#f6f0e2',
    soft: '#bebad0',
    rule: 'rgba(210,210,255,.2)',
    page: '#0f1124',
    light: false,
  },
};

const FRAME = [
  '.oooooo.',
  'ohhhhhho',
  'ohffffso',
  'ohffffso',
  'ohffffso',
  'ohffffso',
  'osssssso',
  '.oooooo.',
];

/** An 8×8 pixel frame as a CSS `url()`, for `border-image` with a 3-pixel slice. */
export function frameURL(c: { o: string; h: string; f: string; s: string }): string {
  const key: Record<string, string> = { o: c.o, h: c.h, f: c.f, s: c.s };
  let rects = '';
  FRAME.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const fill = key[ch];
      if (fill) rects += `<rect x='${x}' y='${y}' width='1' height='1' fill='${fill}'/>`;
    }),
  );
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='8' height='8' shape-rendering='crispEdges'>${rects}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** CSS custom properties for a time of day, your character and your partner's. */
export function lookVars(
  phase: Phase,
  me: Kind,
  partner: Kind,
  designs: { readonly me?: AvatarDesign | null; readonly partner?: AvatarDesign | null } = {},
): Record<string, string> {
  const g = PAPER[phase];
  const a = accentFor(me, designs.me);
  const b = accentFor(partner, designs.partner);
  return {
    '--frame': frameURL({ o: g.o, h: g.hi, f: g.fill, s: g.sh }),
    '--btn': frameURL({ o: a.d, h: a.l, f: a.a, s: a.s }),
    '--field': frameURL({ o: g.o, h: g.sh, f: g.fld, s: g.hi }),
    '--glass': g.fill,
    '--frame-line': g.o,
    '--frame-hi': g.hi,
    '--frame-shade': g.sh,
    '--page': g.page,
    '--ink': g.ink,
    '--ink-soft': g.soft,
    '--rule': g.rule,
    '--accent': a.a,
    '--accent-strong': g.light ? a.d : a.a,
    '--on-accent': ON_ACCENT,
    '--partner': b.s,
    '--partner-strong': g.light ? b.d : b.a,
    '--partner-soft': `color-mix(in srgb, ${b.a} ${g.light ? 45 : 35}%, transparent)`,
    'color-scheme': g.light ? 'light' : 'dark',
  };
}

/** Put the look on an element (normally `<html>`). */
export function applyLook(el: HTMLElement, vars: Record<string, string>): void {
  for (const [k, v] of Object.entries(vars)) el.style.setProperty(k, v);
  el.dataset.light = vars['color-scheme'] === 'light' ? 'true' : 'false';
}

/**
 * CSS size of one art pixel: `target`, rounded to a quarter of a screen pixel so it stays tidy at
 * any display scaling. Held down in small windows, so the window always shows at least `fit` art
 * pixels across and down.
 */
export function pixelSize(
  dpr: number,
  target: number,
  w = Infinity,
  h = Infinity,
  fit: readonly [number, number] = [300, 280],
): number {
  const scale = dpr || 1;
  const want = Math.min(target, Math.max(1, Math.min(w / fit[0], h / fit[1])));
  return Math.max(1, Math.round(want * scale * 4) / 4) / scale;
}
