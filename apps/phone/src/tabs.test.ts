import { describe, expect, it } from 'vitest';
import { tabFor } from './tabs.ts';

describe('tabs', () => {
  it('opens a section by name, including the names used before', () => {
    expect(tabFor('us')).toBe('us');
    expect(tabFor('heart')).toBe('home');
    expect(tabFor('add')).toBe('next');
    expect([tabFor(null), tabFor('nonsense'), tabFor('toString')]).toEqual([
      'home',
      'home',
      'home',
    ]);
  });
});
