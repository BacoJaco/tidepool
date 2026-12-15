import { afterEach, describe, expect, it } from 'vitest';
import { PhotoCache } from './cache.ts';

/** A tiny in-memory stand-in for Cache Storage. */
function fakeCaches() {
  const stores = new Map<string, Map<string, Blob>>();
  return {
    stores,
    api: {
      async open(name: string) {
        const m = stores.get(name) ?? new Map<string, Blob>();
        stores.set(name, m);
        return {
          async match(url: string) {
            const b = m.get(url);
            return b ? new Response(b) : undefined;
          },
          async put(url: string, res: Response) {
            m.set(url, await res.blob());
          },
        };
      },
      async delete(name: string) {
        return stores.delete(name);
      },
    },
  };
}

afterEach(() => {
  delete (globalThis as { caches?: unknown }).caches;
});

describe('PhotoCache', () => {
  it('fetches a photo once, then serves it from the device', async () => {
    const fc = fakeCaches();
    (globalThis as { caches?: unknown }).caches = fc.api;
    let fetches = 0;
    const fetchFn = (async () => {
      fetches += 1;
      return new Response(new Blob([new Uint8Array([1, 2, 3])]));
    }) as typeof fetch;

    const first = new PhotoCache(fetchFn);
    expect(await first.get('scrapbook/a.jpg')).toBeNull();
    expect(await first.put('scrapbook/a.jpg', 'https://signed/1')).toMatch(/^blob:/);

    // A fresh session (new object URLs) still finds it without the network.
    const second = new PhotoCache(fetchFn);
    expect(await second.get('scrapbook/a.jpg')).toMatch(/^blob:/);
    expect(fetches).toBe(1);

    await second.clear();
    expect(fc.stores.size).toBe(0);
  });

  it('falls back to the signed link when there is no Cache Storage or the fetch fails', async () => {
    const cache = new PhotoCache((async () => new Response('', { status: 500 })) as typeof fetch);
    expect(await cache.put('k', 'https://signed/2')).toBe('https://signed/2');
    (globalThis as { caches?: unknown }).caches = fakeCaches().api;
    expect(await cache.put('k', 'https://signed/3')).toBe('https://signed/3');
  });
});
