// The pixel look, ported from the design mockup: translucent "glass" panels with a one-pixel
// outline, highlight and shadow, tinted by the time of day (light glass by day, dark at night),
// and buttons in your character's colour.

import type { AvatarDesign } from '@tidepool/core';
import { ON_ACCENT } from '../scene/avatar.ts';
import { accentFor, type Kind } from '../scene/sprites.ts';
import type { Phase } from '../scene/time.ts';

export interface Glass {
  /** Panel fill. */
  readonly glass: string;
  /** Stronger fill for big cards with forms. */
  readonly panel: string;
  /** Outline, highlight and shadow pixels of a frame. */
  readonly o: string;
  readonly hi: string;
  readonly sh: string;
  /** Text-field fill. */
  readonly fld: string;
  readonly ink: string;
  readonly soft: string;
  readonly rule: string;
  /** Opaque page colour behind everything. */
  readonly page: string;
  readonly light: boolean;
}

export const GLASS: Record<Phase, Glass> = {
  dawn: {
    glass: 'rgba(255,241,246,.78)',
    panel: 'rgba(255,244,248,.96)',
    o: '#5e4568',
    hi: 'rgba(255,255,255,.9)',
    sh: 'rgba(120,80,120,.35)',
    fld: 'rgba(255,255,255,.95)',
    ink: '#2b2034',
    soft: '#64536b',
    rule: 'rgba(80,50,90,.25)',
    page: '#e9d4dc',
    light: true,
  },
  day: {
    glass: 'rgba(236,252,255,.78)',
    panel: 'rgba(240,252,255,.96)',
    o: '#2e6273',
    hi: 'rgba(255,255,255,.95)',
    sh: 'rgba(30,100,120,.3)',
    fld: 'rgba(255,255,255,.95)',
    ink: '#0f2e38',
    soft: '#3f5f68',
    rule: 'rgba(20,80,100,.25)',
    page: '#cfe9ef',
    light: true,
  },
  dusk: {
    glass: 'rgba(52,30,64,.64)',
    panel: 'rgba(44,24,56,.9)',
    o: '#140a1e',
    hi: 'rgba(255,200,190,.5)',
    sh: 'rgba(0,0,0,.35)',
    fld: 'rgba(20,10,30,.55)',
    ink: '#fbeef2',
    soft: '#dcc2d0',
    rule: 'rgba(255,220,230,.22)',
    page: '#2a1830',
    light: false,
  },
  night: {
    glass: 'rgba(14,20,46,.66)',
    panel: 'rgba(12,16,38,.9)',
    o: '#02030a',
    hi: 'rgba(170,185,255,.38)',
    sh: 'rgba(0,0,0,.45)',
    fld: 'rgba(0,0,0,.4)',
    ink: '#eeedf7',
    soft: '#b4b3cc',
    rule: 'rgba(200,205,255,.2)',
    page: '#0b0d1a',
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

/**
 * CSS custom properties for a time of day, your character and your partner's. `scene` is the time
 * of day the beach behind the panels shows; when you keep the panels light at night (or dark by
 * day) the thin glass would let the scene wash out the text, so panels use the stronger fill.
 */
export function lookVars(
  phase: Phase,
  me: Kind,
  partner: Kind,
  scene: Phase = phase,
  designs: { readonly me?: AvatarDesign | null; readonly partner?: AvatarDesign | null } = {},
): Record<string, string> {
  const base = GLASS[phase];
  const g = base.light === GLASS[scene].light ? base : { ...base, glass: base.panel };
  const a = accentFor(me, designs.me);
  const b = accentFor(partner, designs.partner);
  return {
    '--frame': frameURL({ o: g.o, h: g.hi, f: g.glass, s: g.sh }),
    '--panel-frame': frameURL({ o: g.o, h: g.hi, f: g.panel, s: g.sh }),
    '--btn': frameURL({ o: a.d, h: a.l, f: a.a, s: a.s }),
    '--field': frameURL({ o: g.o, h: g.sh, f: g.fld, s: g.hi }),
    '--glass': g.glass,
    '--panel': g.panel,
    '--page': g.page,
    '--ink': g.ink,
    '--ink-soft': g.soft,
    '--rule': g.rule,
    '--accent': a.a,
    '--accent-strong': g.light ? a.d : a.a,
    '--on-accent': ON_ACCENT,
    // Dark in both looks: white text goes on it.
    '--mine': a.d,
    '--partner': b.s,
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
