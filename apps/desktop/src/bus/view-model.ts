import type { SyncState } from '@tidepool/core';
import { nextEvent } from '@tidepool/core/countdown';
import type { CurrentWeather } from '@tidepool/core/weather';
import { heartsToday } from '@tidepool/core/hearts';
import { DEFAULT_NOTIFY, isPaused } from '@tidepool/core/prefs';
import { questionView } from '@tidepool/ui/data/question.ts';
import type { PopupViewModel } from './protocol.ts';

export interface PopupExtras {
  readonly weather: { readonly me: CurrentWeather | null; readonly partner: CurrentWeather | null };
  readonly now: Date;
  /** Signed thumbnail links the host fetched for today's snapshots. */
  readonly snapThumbs?: { readonly mine: string | null; readonly theirs: string | null };
  /** The bucket-list item the host picked for the idea card. */
  readonly ideaId?: string | null;
}

const NO_EXTRAS: PopupExtras = { weather: { me: null, partner: null }, now: new Date(0) };

/**
 * What the popup may know: who is on screen, today's heart tally, the next plan and the weather.
 * Never a session, token, email or anything else from the server.
 */
export function popupViewModel(s: SyncState, extras: PopupExtras = NO_EXTRAS): PopupViewModel {
  const status: PopupViewModel['status'] =
    s.status === 'loading'
      ? 'loading'
      : s.status === 'signedOut' || !s.session
        ? 'signedOut'
        : !s.me || !s.partner
          ? 'unpaired'
          : 'ready';
  const ready = status === 'ready' && s.session && s.me;
  const next = ready ? nextEvent(s.events, extras.now) : null;
  return {
    status,
    offline: s.offline || s.status === 'unavailable',
    me: status === 'signedOut' ? null : s.me,
    partner: status === 'signedOut' ? null : s.partner,
    hearts:
      ready && s.session && s.me
        ? heartsToday(s.pings, s.session.userId, extras.now, s.me.timezone)
        : { mine: 0, theirs: 0 },
    next: next ? { title: next.title, startsAt: next.startsAt } : null,
    weather: ready ? extras.weather : { me: null, partner: null },
    question: ready ? questionView(s.today, s.pendingAnswer) : null,
    snap:
      ready && s.today
        ? {
            mine: s.today.mySnapshot !== null,
            theirs: s.today.partnerSnapped,
            mineThumb: s.today.mySnapshot ? (extras.snapThumbs?.mine ?? null) : null,
            // Only once revealed; the server wouldn't sign it earlier anyway.
            theirsThumb: s.today.partnerSnapshot ? (extras.snapThumbs?.theirs ?? null) : null,
          }
        : null,
    idea: ready ? ideaOf(s, extras.ideaId ?? null) : null,
    paused: !!s.me && isPaused({ ...DEFAULT_NOTIFY, ...s.me.notifyPrefs }, extras.now),
  };
}

function ideaOf(s: SyncState, id: string | null): PopupViewModel['idea'] {
  const item = s.bucket.find((b) => b.id === id && !b.done);
  return item ? { title: item.title } : null;
}
