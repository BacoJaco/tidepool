import type { HistoryDay, ScrapbookEntry, Snapshot } from '@tidepool/core';
import { describe, expect, it } from 'vitest';
import { timeline, type TimelineMonth } from './timeline.ts';

const memory = (id: string, happenedOn: string, tags: string[] = []) =>
  ({
    id,
    happenedOn,
    title: id,
    note: '',
    tags,
    photos: [],
    createdBy: 'me',
  }) as unknown as ScrapbookEntry;
const snap = (day: string, createdBy: string) =>
  ({ id: `${day}-${createdBy}`, day, createdBy }) as unknown as Snapshot;
const question = (day: string, text: string, answers: [string, string][]) =>
  ({
    day,
    prompt: { text },
    answers: answers.map(([createdBy, body]) => ({ createdBy, body })),
  }) as unknown as HistoryDay;

const input = {
  me: 'me',
  scrapbook: [
    memory('Aquarium', '2026-12-19', ['visit']),
    memory('Airport', '2026-12-18'),
    memory('Castle', '2026-11-30'),
  ],
  snapshots: [snap('2026-12-20', 'me'), snap('2026-12-20', 'her'), snap('2026-12-18', 'me')],
  history: [
    question('2026-12-20', 'What made you smile?', [
      ['me', 'Otters'],
      ['her', 'You'],
    ]),
    question('2026-12-17', 'Nobody answered', []),
  ],
};
const shape = (months: TimelineMonth[]) =>
  months.map((m) => [
    m.key,
    ...m.blocks.map((b) => (b.kind === 'day' ? b.day : b.entries.map((e) => e.id).join('+'))),
  ]);

describe('timeline', () => {
  it('puts everything in one list, newest first', () => {
    expect(shape(timeline(input))).toEqual([
      ['2026-12', '2026-12-20', 'Aquarium+Airport', '2026-12-18'],
      ['2026-11', 'Castle'],
    ]);
  });

  it('bundles a day’s snapshots and answers, and skips days with nothing to show', () => {
    const day = timeline(input)[0]!.blocks[0]!;
    if (day.kind !== 'day') throw new Error('expected a day');
    expect([day.mine?.id, day.theirs?.id]).toEqual(['2026-12-20-me', '2026-12-20-her']);
    expect(day.question?.answers.length).toBe(2);
    expect(JSON.stringify(shape(timeline(input)))).not.toContain('2026-12-17');
  });

  it('searches memories, questions and answers', () => {
    expect(shape(timeline(input, { query: 'OTTER' }))).toEqual([['2026-12', '2026-12-20']]);
    expect(shape(timeline(input, { query: 'castle' }))).toEqual([['2026-11', 'Castle']]);
    expect(timeline(input, { query: 'nothing like this' })).toEqual([]);
  });

  it('shows only memories for a tag', () => {
    expect(shape(timeline(input, { tag: 'visit' }))).toEqual([['2026-12', 'Aquarium']]);
  });
});
