// Bucket-list helpers with no dependencies, so the tray popup may import them too.
import type { BucketCategory, BucketItem } from '../datasource/types.ts';

/** Open ideas without a date, in the order you put them. */
export function ideas(items: readonly BucketItem[]): BucketItem[] {
  return items
    .filter((b) => !b.done && !b.dueAt)
    .sort((a, b) => a.sort - b.sort || a.createdAt.localeCompare(b.createdAt));
}

export type Plan = BucketItem & { readonly dueAt: string };

/** Open items with a date still to come, soonest first. */
export function comingUp(items: readonly BucketItem[], now: Date): Plan[] {
  return items
    .filter((b): b is Plan => !b.done && !!b.dueAt && Date.parse(b.dueAt) > now.getTime())
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
}

/** Checked-off items, and plans whose time has passed, newest first. */
export function finished(items: readonly BucketItem[], now: Date): BucketItem[] {
  const when = (b: BucketItem) => Date.parse(b.doneAt ?? b.dueAt ?? b.createdAt);
  return items
    .filter((b) => b.done || (!!b.dueAt && Date.parse(b.dueAt) <= now.getTime()))
    .sort((a, b) => when(b) - when(a));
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
 * The sort value for putting an item at `index` in a list, where `column` is the list's
 * current order without the moving item.
 */
export function sortAt(column: readonly BucketItem[], index: number): number {
  const i = Math.max(0, Math.min(index, column.length));
  return sortBetween(column[i - 1]?.sort, column[i]?.sort);
}

/** A random idea (not done, no date), avoiding `exceptId` when there's another to pick. */
export function pickIdea(
  items: readonly BucketItem[],
  exceptId: string | null = null,
  random: () => number = Math.random,
): BucketItem | null {
  const open = ideas(items);
  const pool = open.length > 1 ? open.filter((b) => b.id !== exceptId) : open;
  return pool[Math.floor(random() * pool.length)] ?? null;
}

/** Tags to start a memory with when an item with this old label is checked off. */
export function memoryTags(category: BucketCategory): string[] {
  switch (category) {
    case 'video-date':
      return ['date-night', 'call'];
    case 'next-visit':
      return ['visit'];
    case 'minecraft':
      return ['minecraft'];
    default:
      return [];
  }
}
