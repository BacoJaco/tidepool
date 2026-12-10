import type { SyncState } from '@tidepool/core';

const recent: { at: string; code: string }[] = [];
let lastCode: string | null = null;

/** Remember the last few error codes (codes only, never messages or server text). */
export function noteState(s: SyncState, now = new Date()): void {
  const code = s.error?.code ?? null;
  if (code && code !== lastCode) {
    recent.push({ at: now.toISOString(), code });
    if (recent.length > 10) recent.shift();
  }
  lastCode = code;
}

export function recentErrors(): readonly { at: string; code: string }[] {
  return recent;
}

/** Windows version from the user agent, e.g. "Windows NT 10.0". */
export function osFrom(ua: string): string {
  return /Windows NT [\d.]+/.exec(ua)?.[0] ?? 'unknown';
}

/** Text for the "Copy diagnostics" button: enough to debug sync, nothing personal. */
export function diagnosticsText(input: {
  version: string;
  userAgent: string;
  state: SyncState;
  errors: readonly { at: string; code: string }[];
}): string {
  const s = input.state;
  return [
    `Tidepool ${input.version}`,
    `OS: ${osFrom(input.userAgent)}`,
    `Status: ${s.status}${s.offline ? ' (offline)' : ''}`,
    `Realtime: ${s.realtime}`,
    `Paired: ${s.partner ? 'yes' : 'no'}`,
    `Last sync: ${s.lastSyncAt ?? 'never'}`,
    `Recent errors: ${input.errors.length ? input.errors.map((e) => `${e.at} ${e.code}`).join(', ') : 'none'}`,
  ].join('\n');
}
