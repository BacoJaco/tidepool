// City search for onboarding (Open-Meteo geocoding; free for non-commercial use, CC BY 4.0).
// Coordinates are rounded to 2 decimals (~1 km) before they leave this module.

export interface Place {
  readonly label: string;
  readonly lat: number;
  readonly lon: number;
  readonly timezone: string | null;
}

export interface Geocoder {
  search(query: string, signal?: AbortSignal): Promise<Place[]>;
}

interface OpenMeteoResult {
  name: string;
  latitude: number;
  longitude: number;
  timezone?: string;
  admin1?: string;
  country_code?: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export class OpenMeteoGeocoder implements Geocoder {
  constructor(private readonly fetchFn: typeof fetch = (...a) => fetch(...a)) {}

  async search(query: string, signal?: AbortSignal): Promise<Place[]> {
    const q = query.trim();
    if (q.length < 2) return [];
    const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
    url.searchParams.set('name', q);
    url.searchParams.set('count', '8');
    url.searchParams.set('language', 'en');
    url.searchParams.set('format', 'json');
    const res = await this.fetchFn(url, signal ? { signal } : {});
    if (!res.ok) return [];
    const body = (await res.json()) as { results?: OpenMeteoResult[] };
    return (body.results ?? []).map((r) => ({
      label: [r.name, r.admin1, r.country_code].filter(Boolean).join(', '),
      lat: round2(r.latitude),
      lon: round2(r.longitude),
      timezone: r.timezone ?? null,
    }));
  }
}

export const WEATHER_ATTRIBUTION = {
  text: 'Weather data by Open-Meteo.com',
  url: 'https://open-meteo.com/',
} as const;
