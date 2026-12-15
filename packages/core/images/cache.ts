// Photo bytes kept on this device (Cache Storage), keyed by bucket and path. Paths never change
// content (each photo gets a new path), so once fetched a photo shows instantly, offline too.
// Signed links expire after an hour; the cached bytes don't. Wiped on sign-out.

const CACHE_NAME = 'tidepool-photos';
const keyUrl = (key: string) => `https://photos.tidepool.invalid/${encodeURI(key)}`;

export class PhotoCache {
  readonly #objectUrls = new Map<string, string>();

  constructor(private readonly fetchFn: typeof fetch = (...a) => fetch(...a)) {}

  #store(): Promise<Cache> | null {
    try {
      return typeof caches === 'undefined' ? null : caches.open(CACHE_NAME);
    } catch {
      return null;
    }
  }

  /** A displayable URL for a cached photo, or null when it isn't on this device yet. */
  async get(key: string): Promise<string | null> {
    const hit = this.#objectUrls.get(key);
    if (hit) return hit;
    const store = await this.#store()?.catch(() => null);
    const res = await store?.match(keyUrl(key)).catch(() => undefined);
    if (!res) return null;
    return this.#remember(key, await res.blob());
  }

  /** Fetch the photo through its signed link and keep it. Falls back to the link itself. */
  async put(key: string, signedUrl: string): Promise<string> {
    const store = await this.#store()?.catch(() => null);
    if (!store) return signedUrl;
    try {
      const res = await this.fetchFn(signedUrl);
      if (!res.ok) return signedUrl;
      const blob = await res.blob();
      await store
        .put(keyUrl(key), new Response(blob, { headers: { 'content-type': 'image/jpeg' } }))
        .catch(() => undefined);
      return this.#remember(key, blob);
    } catch {
      return signedUrl;
    }
  }

  async clear(): Promise<void> {
    for (const url of this.#objectUrls.values()) URL.revokeObjectURL(url);
    this.#objectUrls.clear();
    if (typeof caches !== 'undefined') await caches.delete(CACHE_NAME).catch(() => false);
  }

  #remember(key: string, blob: Blob): string {
    const url = URL.createObjectURL(blob);
    this.#objectUrls.set(key, url);
    return url;
  }
}
