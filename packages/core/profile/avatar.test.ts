import { describe, expect, it } from 'vitest';
import { colourOf, isPlain, MAX_SAVED, paintKey, parseDesign, parseSaved } from './avatar.ts';
import { DEFAULT_THEME, parseTheme } from './theme.ts';

describe('parseDesign', () => {
  it('keeps colours for the parts that character has', () => {
    const d = parseDesign({
      kind: 'fish',
      colours: { body: '#3366FF', shell: '#000000' },
      paint: {},
    });
    expect(d).toEqual({ kind: 'fish', colours: { body: '#3366ff' }, paint: {} });
  });

  it('drops bad colours and pixels off the canvas', () => {
    const d = parseDesign({
      kind: 'turtle',
      colours: { shell: 'red', skin: '#12345g' },
      paint: { '3,4': '#ffffff', '28,0': '#ffffff', '0,20': '#ffffff', 'a,b': '#ffffff', '1,1': 5 },
    });
    expect(d).toEqual({ kind: 'turtle', colours: {}, paint: { '3,4': '#ffffff' } });
  });

  it('needs a real character', () => {
    for (const raw of [null, 'fish', [], {}, { kind: 'shark' }])
      expect(parseDesign(raw)).toBeNull();
  });
});

describe('parseSaved', () => {
  it('always gives five slots, with accessories checked', () => {
    const s = parseSaved([null, { kind: 'fish', colours: {}, paint: {}, accessory: 'jetpack' }]);
    expect(s).toHaveLength(MAX_SAVED);
    expect(s[0]).toBeNull();
    expect(s[1]).toEqual({ kind: 'fish', colours: {}, paint: {}, accessory: null });
    expect(parseSaved('x')).toEqual([null, null, null, null, null]);
  });

  it('ignores anything past the fifth slot', () => {
    const look = { kind: 'turtle', colours: {}, paint: {}, accessory: 'bow' };
    expect(parseSaved(Array(8).fill(look)).filter(Boolean)).toHaveLength(MAX_SAVED);
  });
});

describe('helpers', () => {
  it('knows when a design changes nothing', () => {
    expect(isPlain({ kind: 'fish', colours: { body: '#e0709a' }, paint: {} })).toBe(true);
    expect(isPlain({ kind: 'fish', colours: { body: '#000000' }, paint: {} })).toBe(false);
    expect(isPlain({ kind: 'fish', colours: {}, paint: { '1,1': '#000000' } })).toBe(false);
  });

  it('falls back to the character colours', () => {
    expect(colourOf(null, 'skin')).toBe('#58b086');
    expect(colourOf({ kind: 'turtle', colours: { skin: '#000000' }, paint: {} }, 'skin')).toBe(
      '#000000',
    );
  });

  it('keys pixels only on the canvas', () => {
    expect(paintKey(0, 0)).toBe('0,0');
    expect(paintKey(27, 19)).toBe('27,19');
    expect(paintKey(-1, 0)).toBeNull();
    expect(paintKey(1.5, 0)).toBeNull();
  });
});

describe('theme', () => {
  it('starts with no design and five empty slots', () => {
    expect(parseTheme({})).toEqual(DEFAULT_THEME);
    expect(DEFAULT_THEME.avatar).toBeNull();
    expect(DEFAULT_THEME.saved).toEqual([null, null, null, null, null]);
  });
});
