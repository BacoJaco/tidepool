// Little things your character can wear. They unlock as the two of you use Tidepool: every
// answered day, scrapbook memory and finished bucket-list idea is a keepsake. Totals only, never
// streaks, so a quiet week never takes anything away.
import type { BucketItem, HistoryDay, ScrapbookEntry } from '../datasource/types.ts';

export type AccessoryId = 'flower' | 'bow' | 'sunhat' | 'crown';

/** In unlock order, with how many keepsakes each needs. */
export const ACCESSORIES: readonly { readonly id: AccessoryId; readonly at: number }[] = [
  { id: 'flower', at: 3 },
  { id: 'bow', at: 10 },
  { id: 'sunhat', at: 25 },
  { id: 'crown', at: 50 },
];

export function isAccessoryId(v: unknown): v is AccessoryId {
  return ACCESSORIES.some((a) => a.id === v);
}

/** Days you both answered, plus memories, plus finished ideas. Shared, so you earn them together. */
export function keepsakes(s: {
  readonly history: readonly HistoryDay[];
  readonly scrapbook: readonly ScrapbookEntry[];
  readonly bucket: readonly BucketItem[];
}): number {
  const days = s.history.filter((d) => new Set(d.answers.map((a) => a.createdBy)).size >= 2).length;
  return days + s.scrapbook.length + s.bucket.filter((b) => b.done).length;
}

export function isUnlocked(id: AccessoryId, count: number): boolean {
  return count >= (ACCESSORIES.find((a) => a.id === id)?.at ?? Infinity);
}
