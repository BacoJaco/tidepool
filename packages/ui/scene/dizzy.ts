// Five quick hits leave a character dizzy, and it can't be hit again for a minute.

export const DIZZY_AFTER = 5;
/** Hits this close together count as quick (ms). */
export const QUICK_MS = 60_000;
export const DIZZY_MS = 60_000;

export class DizzyMeter {
  readonly #hits = new Map<string, number[]>();

  /** Count `n` hits on `id` at `now`. True when that makes it dizzy; the count then starts over. */
  hit(id: string, now: number, n = 1): boolean {
    const recent = (this.#hits.get(id) ?? []).filter((t) => t > now - QUICK_MS);
    for (let i = 0; i < n; i++) recent.push(now);
    const dizzy = recent.length >= DIZZY_AFTER;
    this.#hits.set(id, dizzy ? [] : recent);
    return dizzy;
  }
}
