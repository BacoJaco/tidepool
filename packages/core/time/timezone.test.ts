import { describe, expect, it } from 'vitest';
import { detectTimezone, isValidTimezone, listTimezones } from './timezone.ts';

describe('timezone helpers', () => {
  it('detects a valid zone', () => {
    expect(isValidTimezone(detectTimezone())).toBe(true);
  });
  it('validates zones', () => {
    expect(isValidTimezone('America/New_York')).toBe(true);
    expect(isValidTimezone('Mars/Olympus_Mons')).toBe(false);
  });
  it('lists zones including UTC', () => {
    expect(listTimezones()).toContain('UTC');
    expect(listTimezones()).toContain('Europe/London');
  });
});
