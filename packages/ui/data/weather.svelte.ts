// Keeps both people's current weather fresh (every 30 minutes) for the dashboard and the scene.
// Lives in the host window or the phone app; the popup receives the values over the bus.

import type { Condition, CurrentWeather, WeatherService } from '@tidepool/core/weather';
import type { IconName } from '../look/icons.ts';
import type { Weather } from '../scene/time.ts';

const REFRESH_MS = 30 * 60_000;

export class LiveWeather {
  me = $state<CurrentWeather | null>(null);
  partner = $state<CurrentWeather | null>(null);

  constructor(private readonly service: WeatherService) {}

  /**
   * Start tracking these coordinates (null when a person has no city). Returns a stop function;
   * call it from an $effect that depends only on the coordinates.
   */
  track(
    meAt: readonly [number, number] | null,
    partnerAt: readonly [number, number] | null,
  ): () => void {
    let live = true;
    const load = async () => {
      const [m, p] = await Promise.all([
        meAt ? this.service.current(...meAt) : null,
        partnerAt ? this.service.current(...partnerAt) : null,
      ]);
      if (!live) return;
      this.me = m;
      this.partner = p;
    };
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }
}

/** "lat,lon" or null, so an $effect re-runs only when a city actually changes. */
export const placeKey = (p: { lat: number | null; lon: number | null } | null): string | null =>
  p && p.lat !== null && p.lon !== null ? `${p.lat},${p.lon}` : null;

export const fromPlaceKey = (k: string | null): [number, number] | null => {
  if (!k) return null;
  const [lat, lon] = k.split(',').map(Number);
  return lat === undefined || lon === undefined ? null : [lat, lon];
};

export function weatherIcon(w: CurrentWeather): IconName {
  const byCondition: Record<Condition, IconName> = {
    clear: w.isDay ? 'sun' : 'moon',
    cloudy: 'cloud',
    fog: 'fog',
    drizzle: 'rain',
    rain: 'rain',
    snow: 'snow',
    storm: 'storm',
  };
  return byCondition[w.condition];
}

/** What the beach shows for your real weather. */
export function sceneWeather(w: CurrentWeather | null): Weather {
  if (!w) return 'clear';
  const map: Record<Condition, Weather> = {
    clear: 'clear',
    cloudy: 'cloudy',
    fog: 'fog',
    drizzle: 'rain',
    rain: 'rain',
    snow: 'cloudy',
    storm: 'rain',
  };
  return map[w.condition];
}
