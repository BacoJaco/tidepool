// Bucket-list helpers with no dependencies, so the tray popup may import them too.
import type { BucketCategory, BucketItem } from '../datasource/types.ts';

/** Items of one category in display order: by sort, then oldest first. */
export function inCategory(
  items: readonly BucketItem[],
  category: BucketCategory,
  done = false,
): BucketItem[] {
  return items
    .filter((b) => b.category === category && b.done === done)
    .sort((a, b) => a.sort - b.sort || a.createdAt.localeCompare(b.createdAt));
}

/**
 * A sort value that falls between two neighbours (either may be missing). Halving the gap leaves
 * room for about 50 moves into the same spot before two values could meet, so the caller
 * renumbers the column when `needsRenumber` says the gap got too small.
 */
export function sortBetween(before: number | undefined, after: number | undefined): number {
  if (before === undefined && after === undefined) return 0;
  if (before === undefined) return (after as number) - 1;
  if (after === undefined) return before + 1;
  return before + (after - before) / 2;
}

/** True when two neighbouring sort values are too close to split again safely. */
export function needsRenumber(sorts: readonly number[]): boolean {
  for (let i = 1; i < sorts.length; i++)
    if ((sorts[i] as number) - (sorts[i - 1] as number) < 1e-9) return true;
  return false;
}

/**
 * The sort value for putting an item at `index` in a column, where `column` is the column's
 * current order without the moving item.
 */
export function sortAt(column: readonly BucketItem[], index: number): number {
  const i = Math.max(0, Math.min(index, column.length));
  return sortBetween(column[i - 1]?.sort, column[i]?.sort);
}

/** A random item not done yet, avoiding `exceptId` when there's another to pick. */
export function pickIdea(
  items: readonly BucketItem[],
  exceptId: string | null = null,
  random: () => number = Math.random,
): BucketItem | null {
  const open = items.filter((b) => !b.done);
  const pool = open.length > 1 ? open.filter((b) => b.id !== exceptId) : open;
  return pool[Math.floor(random() * pool.length)] ?? null;
}

/** Tags to start a memory with when an item in this category is checked off. */
export function memoryTags(category: BucketCategory): string[] {
  switch (category) {
    case 'video-date':
      return ['date-night', 'call'];
    case 'next-visit':
      return ['visit'];
    case 'minecraft':
      return ['minecraft'];
    default:
      return ['milestone'];
  }
}
