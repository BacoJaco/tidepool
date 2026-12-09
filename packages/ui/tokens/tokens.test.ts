import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { themes } from './index.ts';

// Guards against the CSS files and the TS token table drifting apart.
describe('theme tokens', () => {
  for (const [name, tokens] of Object.entries(themes)) {
    it(`${name}.css matches tokens/index.ts`, () => {
      const css = readFileSync(new URL(`./${name}.css`, import.meta.url), 'utf8').toLowerCase();
      for (const [prop, value] of Object.entries(tokens)) {
        expect(css, prop).toContain(`${prop}: ${value.toLowerCase()};`);
      }
    });
  }
});
