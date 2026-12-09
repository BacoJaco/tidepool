import { describe, expect, it } from 'vitest';
import { en } from './en.ts';
import { t } from './index.ts';

describe('t()', () => {
  it('returns the English string', () => {
    expect(t('app.name')).toBe('Tidepool');
  });

  it('has no empty strings', () => {
    for (const [key, value] of Object.entries(en)) {
      expect(value.trim(), key).not.toBe('');
    }
  });
});
