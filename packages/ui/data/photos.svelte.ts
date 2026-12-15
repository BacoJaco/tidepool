// Signed links for snapshot files, loaded on demand and shared by every photo on screen.

import type { PhotoBucket, SyncService } from '@tidepool/core';

export class PhotoLinks {
  urls = $state<Record<string, string>>({});
  /** Paths already asked for (not reactive on purpose). */
  #asked: Record<string, true> = {};

  /** A getter, so the component's current `sync` prop is used. */
  constructor(
    private readonly sync: () => SyncService,
    private readonly bucket: PhotoBucket = 'snapshots',
  ) {}

  /** Ask for links to any of these paths not asked for yet. */
  want(paths: readonly (string | null | undefined)[]): void {
    const fresh = paths.filter((p): p is string => !!p && !this.#asked[p]);
    if (!fresh.length) return;
    for (const p of fresh) this.#asked[p] = true;
    void this.sync()
      .photoUrls(fresh, this.bucket)
      .then((got) => {
        this.urls = { ...this.urls, ...got };
      });
  }
}

/** Save a photo to the computer (a normal browser download). */
export async function downloadPhoto(url: string, name: string): Promise<boolean> {
  try {
    const blob = await (await fetch(url)).blob();
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
    return true;
  } catch {
    return false;
  }
}
