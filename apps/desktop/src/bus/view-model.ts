import type { SyncState } from '@tidepool/core';
import type { PopupViewModel } from './protocol.ts';

/** What the popup may know: who is on screen and whether we're connected. Nothing else. */
export function popupViewModel(s: SyncState): PopupViewModel {
  const status: PopupViewModel['status'] =
    s.status === 'loading'
      ? 'loading'
      : s.status === 'signedOut' || !s.session
        ? 'signedOut'
        : !s.me || !s.partner
          ? 'unpaired'
          : 'ready';
  return {
    status,
    offline: s.offline || s.status === 'unavailable',
    me: status === 'signedOut' ? null : s.me,
    partner: status === 'signedOut' ? null : s.partner,
  };
}
