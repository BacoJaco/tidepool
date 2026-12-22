import { describe, expect, it } from 'vitest';
import type { BucketItem } from '../datasource/types.ts';
import {
  comingUp,
  finished,
  ideas,
  memoryTags,
  needsRenumber,
  pickIdea,
  sortAt,
  sortBetween,
} from './bucket.ts';

const item = (id: string, sort: number, extra: Partial<BucketItem> = {}): BucketItem => ({
  id,
  createdBy: 'u',
  title: id,
  note: '',
  category: 'someday',
  done: false,
  doneAt: null,
  doneBy: null,
  scrapbookEntryId: null,
  dueAt: null,
  sort,
  createdAt: '2026-01-01T00:00:00Z',
  clientId: null,
  ...extra,
});

describe('bucket order', () => {
  it('finds a value between neighbours', () => {
    expect(sortBetween(undefined, undefined)).toBe(0);
    expect(sortBetween(undefined, 3)).toBe(2);
    expect(sortBetween(3, undefined)).toBe(4);
    expect(sortBetween(1, 2)).toBe(1.5);
  });

  it('places an item at an index in a column', () => {
    const col = [item('a', 0), item('b', 1), item('c', 2)];
    expect(sortAt(col, 0)).toBe(-1);
    expect(sortAt(col, 1)).toBe(0.5);
    expect(sortAt(col, 3)).toBe(3);
    expect(sortAt(col, 99)).toBe(3);
  });

  it('says when repeated moves into one spot need a renumber', () => {
    let hi = 1;
    for (let i = 0; i < 60; i++) hi = sortBetween(0, hi);
    expect(needsRenumber([0, hi])).toBe(true);
    expect(needsRenumber([0, 0.5, 1])).toBe(false);
  });

  it('splits the list into coming up, ideas and finished', () => {
    const now = new Date('2026-12-10T12:00:00Z');
    const items = [
      item('b', 2),
      item('a', 1, { category: 'minecraft' }),
      item('later', 0, { dueAt: '2027-01-05T00:00:00Z' }),
      item('soon', 0, { dueAt: '2026-12-20T00:00:00Z' }),
      item('passed', 0, { dueAt: '2026-12-01T00:00:00Z' }),
      item('did', 0, { done: true, doneAt: '2026-12-05T00:00:00Z' }),
      item('did early', 0, {
        done: true,
        doneAt: '2026-12-09T00:00:00Z',
        dueAt: '2026-12-30T00:00:00Z',
      }),
    ];
    const ids = (xs: readonly BucketItem[]) => xs.map((b) => b.id);
    expect(ids(ideas(items))).toEqual(['a', 'b']);
    expect(ids(comingUp(items, now))).toEqual(['soon', 'later']);
    expect(ids(finished(items, now))).toEqual(['did early', 'did', 'passed']);
  });
});

describe('ideas', () => {
  it('picks an open item and avoids the current one', () => {
    const items = [item('a', 0), item('b', 1), item('c', 2, { done: true })];
    expect(pickIdea(items, 'a', () => 0)?.id).toBe('b');
    expect(pickIdea(items, null, () => 0.99)?.id).toBe('b');
    expect(pickIdea([item('a', 0)], 'a')?.id).toBe('a');
    expect(pickIdea([item('c', 0, { done: true })])).toBeNull();
    expect(pickIdea([item('p', 0, { dueAt: '2027-01-05T00:00:00Z' })])).toBeNull();
  });

  it('suggests memory tags from the old labels', () => {
    expect(memoryTags('minecraft')).toEqual(['minecraft']);
    expect(memoryTags('next-visit')).toEqual(['visit']);
    expect(memoryTags('someday')).toEqual([]);
  });
});
