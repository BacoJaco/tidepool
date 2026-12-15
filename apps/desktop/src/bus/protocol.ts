// Typed host <-> popup message bus (§6.3). The popup is a thin view: it never holds a session or
// talks to the server; it asks the host window for everything through these messages.

import type { Profile } from '@tidepool/core';
import type { CurrentWeather } from '@tidepool/core/weather';
import type { QuestionView } from '@tidepool/ui/data/question.ts';

export type BusRequest =
  | { t: 'snapshot:get' }
  | { t: 'question:submit'; body: string }
  | { t: 'question:draftGet'; day: string }
  | { t: 'question:draftSet'; day: string; body: string }
  | { t: 'ping:send' }
  | { t: 'bucket:shuffle' }
  | { t: 'notify:pause'; until: 'hour' | 'tomorrow' | 'off' }
  | { t: 'window:openMain'; route?: string };

/** Who is on screen. Profiles only: never a session, token or email. */
export interface PopupViewModel {
  readonly status: 'loading' | 'signedOut' | 'unpaired' | 'ready';
  readonly offline: boolean;
  readonly me: Profile | null;
  readonly partner: Profile | null;
  /** Hearts sent today by each of you. */
  readonly hearts: { readonly mine: number; readonly theirs: number };
  /** The soonest upcoming plan, for the countdown. */
  readonly next: { readonly title: string; readonly startsAt: string } | null;
  readonly weather: { readonly me: CurrentWeather | null; readonly partner: CurrentWeather | null };
  /** Today's question with the answers you may see. */
  readonly question: QuestionView | null;
  /** Today's snapshots: who has sent one, and thumbnails once they're revealed. */
  readonly snap: {
    readonly mine: boolean;
    readonly theirs: boolean;
    readonly mineThumb: string | null;
    readonly theirsThumb: string | null;
  } | null;
  /** A bucket-list idea for tonight (the host picks it; Shuffle asks for another). */
  readonly idea: { readonly title: string } | null;
  /** Notifications are paused (the footer bell offers Resume). */
  readonly paused: boolean;
}

export type BusEvent =
  | { t: 'vm:update'; vm: PopupViewModel }
  | { t: 'toast'; kind: 'ok' | 'error'; msg: string }
  /** A heart from your partner just arrived. */
  | { t: 'heart:in' };

export type BusEnvelope<T> = T & { requestId: string };

export type BusResponse =
  | { requestId: string; ok: true; data: unknown }
  | { requestId: string; ok: false; error: BusErrorCode };

export type BusErrorCode = 'offline' | 'bad_request' | 'unsupported' | 'rate_limited' | 'failed';

export const BUS_TIMEOUT_MS = 5_000;

/** Event names on the Tauri event bus. */
export const BUS = {
  request: 'bus:req',
  response: 'bus:res',
  event: 'bus:evt',
} as const;
