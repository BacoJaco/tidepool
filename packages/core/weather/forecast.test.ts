import { describe, expect, it } from 'vitest';
import { conditionFor, formatTemp, WEATHER_TTL_MS, WeatherService } from './forecast.ts';

function fakeFetch(bodies: unknown[]) {
  const calls: string[] = [];
  const fn = (async (url: URL | string) => {
    calls.push(String(url));
    const body = bodies.shift();
    if (body instanceof Error) throw body;
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  return { fn, calls };
}

const reply = (temp: number, code: number, isDay = 1) => ({
  current: { temperature_2m: temp, weather_code: code, is_day: isDay },
});

describe('weather', () => {
  it('maps WMO codes to conditions', () => {
    expect([0, 2, 45, 53, 63, 81, 73, 95, 99].map(conditionFor)).toEqual([
      'clear',
      'cloudy',
      'fog',
      'drizzle',
      'rain',
      'rain',
      'snow',
      'storm',
      'storm',
    ]);
  });

  it('formats temperatures in the person’s unit', () => {
    expect(formatTemp(22.4, 'C')).toBe('22°C');
    expect(formatTemp(22.4, 'F')).toBe('72°F');
    expect(formatTemp(-0.2, 'C')).toBe('0°C');
  });

  it('caches for 30 minutes, then refetches; keeps the last value when offline', async () => {
    let now = 1_000_000;
    const { fn, calls } = fakeFetch([reply(10, 0), reply(12, 61), new Error('offline')]);
    const w = new WeatherService({ fetchFn: fn, now: () => now });

    expect((await w.current(47.61, -122.33))?.condition).toBe('clear');
    expect((await w.current(47.61, -122.33))?.tempC).toBe(10);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('latitude=47.61');

    now += WEATHER_TTL_MS;
    expect((await w.current(47.61, -122.33))?.condition).toBe('rain');
    now += WEATHER_TTL_MS;
    expect((await w.current(47.61, -122.33))?.tempC).toBe(12);
    expect(calls).toHaveLength(3);
  });

  it('reads a fresh value from the persistent store without fetching', async () => {
    const stored = new Map<string, unknown>();
    const { fn, calls } = fakeFetch([reply(5, 3)]);
    const first = new WeatherService({
      fetchFn: fn,
      store: { get: async (k) => stored.get(k), set: async (k, v) => void stored.set(k, v) },
    });
    await first.current(1, 2);
    const second = new WeatherService({
      fetchFn: fn,
      store: { get: async (k) => stored.get(k), set: async (k, v) => void stored.set(k, v) },
    });
    expect((await second.current(1, 2))?.condition).toBe('cloudy');
    expect(calls).toHaveLength(1);
  });
});
