import { describe, expect, it } from 'vitest';
import { OpenMeteoGeocoder } from './geocode.ts';

describe('OpenMeteoGeocoder', () => {
  it('labels places and rounds coordinates to ~1 km', async () => {
    const fake = (async () =>
      new Response(
        JSON.stringify({
          results: [
            {
              name: 'Portland',
              admin1: 'Oregon',
              country_code: 'US',
              latitude: 45.52345,
              longitude: -122.67621,
              timezone: 'America/Los_Angeles',
            },
          ],
        }),
      )) as unknown as typeof fetch;
    const places = await new OpenMeteoGeocoder(fake).search('Portland');
    expect(places).toEqual([
      { label: 'Portland, Oregon, US', lat: 45.52, lon: -122.68, timezone: 'America/Los_Angeles' },
    ]);
  });

  it('skips very short queries', async () => {
    const boom = (() => {
      throw new Error('should not fetch');
    }) as unknown as typeof fetch;
    expect(await new OpenMeteoGeocoder(boom).search('P')).toEqual([]);
  });
});
