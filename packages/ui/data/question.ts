// Today's question, flattened for the question card (and safe to send to the popup).

import type { Today } from '@tidepool/core';

export interface QuestionView {
  readonly day: string;
  readonly prompt: string | null;
  readonly myAnswer: string | null;
  /** Only present once you've answered too (the blind reveal). */
  readonly partnerAnswer: string | null;
  readonly partnerAnswered: boolean;
  readonly rolloverAt: string;
  /** An answer waiting to be sent (offline). */
  readonly pending: string | null;
}

export function questionView(
  today: Today | null,
  pending: { readonly day: string; readonly body: string } | null,
): QuestionView | null {
  if (!today) return null;
  return {
    day: today.day,
    prompt: today.prompt?.text ?? null,
    myAnswer: today.myAnswer?.body ?? null,
    partnerAnswer: today.partnerAnswer?.body ?? null,
    partnerAnswered: today.partnerAnswered,
    rolloverAt: today.rolloverAt,
    pending: pending && !today.myAnswer ? pending.body : null,
  };
}
