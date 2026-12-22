// The Us timeline: memories, daily snapshots and answers in one list, newest first. A day's
// snapshots and answers share one row; memories next to each other share one block.

import type { HistoryDay, ScrapbookEntry, Snapshot } from '@tidepool/core';

export interface DayBlock {
  readonly kind: 'day';
  readonly day: string;
  readonly mine: Snapshot | null;
  readonly theirs: Snapshot | null;
  /** The day's question, when at least one answer can be seen. */
  readonly question: HistoryDay | null;
}

export interface MemoryBlock {
  readonly kind: 'memories';
  readonly entries: readonly ScrapbookEntry[];
}

export interface TimelineMonth {
  /** 'YYYY-MM' */
  readonly key: string;
  readonly blocks: readonly (DayBlock | MemoryBlock)[];
}

export interface TimelineInput {
  readonly me: string;
  readonly scrapbook: readonly ScrapbookEntry[];
  readonly snapshots: readonly Snapshot[];
  readonly history: readonly HistoryDay[];
}

export interface TimelineFilter {
  readonly query?: string;
  /** Only memories carry tags, so picking one hides the daily rows. */
  readonly tag?: string | null;
}

export function timeline(input: TimelineInput, filter: TimelineFilter = {}): TimelineMonth[] {
  const q = (filter.query ?? '').trim().toLowerCase();
  const tag = filter.tag ?? null;
  const has = (s: string) => s.toLowerCase().includes(q);

  const memories = new Map<string, ScrapbookEntry[]>();
  for (const e of input.scrapbook) {
    if (tag && !e.tags.includes(tag)) continue;
    if (q && !has(e.title) && !has(e.note) && !e.tags.some(has)) continue;
    memories.set(e.happenedOn, [...(memories.get(e.happenedOn) ?? []), e]);
  }

  const days = new Map<string, DayBlock>();
  if (!tag) {
    const at = (day: string): DayBlock =>
      days.get(day) ?? { kind: 'day', day, mine: null, theirs: null, question: null };
    for (const s of input.snapshots)
      days.set(s.day, { ...at(s.day), [s.createdBy === input.me ? 'mine' : 'theirs']: s });
    for (const h of input.history)
      if (h.answers.length) days.set(h.day, { ...at(h.day), question: h });
    // A search looks through questions and answers; photos have no words to match.
    if (q)
      for (const [day, d] of days)
        if (
          !d.question ||
          !(has(d.question.prompt.text) || d.question.answers.some((a) => has(a.body)))
        )
          days.delete(day);
  }

  const months: { key: string; blocks: (DayBlock | MemoryBlock)[] }[] = [];
  for (const day of [...new Set([...memories.keys(), ...days.keys()])].sort().reverse()) {
    const key = day.slice(0, 7);
    let month = months.at(-1);
    if (month?.key !== key) months.push((month = { key, blocks: [] }));
    const entries = memories.get(day);
    if (entries) {
      const last = month.blocks.at(-1);
      if (last?.kind === 'memories')
        month.blocks[month.blocks.length - 1] = {
          kind: 'memories',
          entries: [...last.entries, ...entries],
        };
      else month.blocks.push({ kind: 'memories', entries });
    }
    const daily = days.get(day);
    if (daily) month.blocks.push(daily);
  }
  return months;
}
