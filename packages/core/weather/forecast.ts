// Current weather for a profile's city (Open-Meteo forecast API; free for non-commercial use,
// CC BY 4.0, no key). Coordinates are already rounded to ~1 km in the profile. Results are cached
// for 30 minutes per place, in memory and in an optional persistent store, so the popup and a
// restart don't refetch.

export { WEATHER_ATTRIBUTION } from './geocode.ts';

export type Condition = 'clear' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';

export interface CurrentWeather {
  readonly tempC: number;
  readonly condition: Condition;
  readonly isDay: boolean;
  /** When it was fetched (ms since epoch). */
  readonly fetchedAt: number;
}

/** WMO weather interpretation codes, as Open-Meteo reports them. */
export function conditionFor(code: number): Condition {
  if (code <= 1) return 'clear';
  if (code <= 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'cloudy';
}

/** "72°F" / "22°C", rounded. */
export function formatTemp(tempC: number, unit: 'F' | 'C'): string {
  const v = unit === 'F' ? (tempC * 9) / 5 + 32 : tempC;
  // Avoid "-0°".
  return `${Math.round(v) || 0}°${unit}`;
}

export interface WeatherStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

export const WEATHER_TTL_MS = 30 * 60_000;

const keyFor = (lat: number, lon: number) => `weather:${lat.toFixed(2)},${lon.toFixed(2)}`;

function isWeather(v: unknown): v is CurrentWeather {
  const w = v as Partial<CurrentWeather> | null;
  return (
    typeof w === 'object' &&
    w !== null &&
    typeof w.tempC === 'number' &&
    typeof w.condition === 'string' &&
    typeof w.isDay === 'boolean' &&
    typeof w.fetchedAt === 'number'
  );
}

export class WeatherService {
  readonly #memory = new Map<string, CurrentWeather>();
  readonly #inflight = new Map<string, Promise<CurrentWeather | null>>();

  constructor(
    private readonly opts: {
      fetchFn?: typeof fetch;
      store?: WeatherStore;
      now?: () => number;
    } = {},
  ) {}

  #now() {
    return this.opts.now?.() ?? Date.now();
  }

  /**
   * Weather for a place, from cache when fresh. When the network fails, returns the last known
   * value (even if stale) or null; it never throws.
   */
  async current(lat: number, lon: number): Promise<CurrentWeather | null> {
    const key = keyFor(lat, lon);
    let cached = this.#memory.get(key);
    if (!cached && this.opts.store) {
      const stored = await this.opts.store.get(key).catch(() => undefined);
      if (isWeather(stored)) this.#memory.set(key, (cached = stored));
    }
    if (cached && this.#now() - cached.fetchedAt < WEATHER_TTL_MS) return cached;

    let p = this.#inflight.get(key);
    if (!p) {
      p = this.#fetch(lat, lon).finally(() => this.#inflight.delete(key));
      this.#inflight.set(key, p);
    }
    const fresh = await p;
    if (!fresh) return cached ?? null;
    this.#memory.set(key, fresh);
    await this.opts.store?.set(key, fresh).catch(() => undefined);
    return fresh;
  }

  async #fetch(lat: number, lon: number): Promise<CurrentWeather | null> {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', lat.toFixed(2));
    url.searchParams.set('longitude', lon.toFixed(2));
    url.searchParams.set('current', 'temperature_2m,weather_code,is_day');
    try {
      const fetchFn = this.opts.fetchFn ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
      const res = await fetchFn(url);
      if (!res.ok) return null;
      const body = (await res.json()) as {
        current?: { temperature_2m?: number; weather_code?: number; is_day?: number };
      };
      const c = body.current;
      if (typeof c?.temperature_2m !== 'number' || typeof c.weather_code !== 'number') return null;
      return {
        tempC: c.temperature_2m,
        condition: conditionFor(c.weather_code),
        isDay: c.is_day !== 0,
        fetchedAt: this.#now(),
      };
    } catch {
      return null;
    }
  }
}
