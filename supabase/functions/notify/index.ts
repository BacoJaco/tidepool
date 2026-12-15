// Sends phone push notifications. Called only by the database (private.post_notify), with a
// shared secret, when something happens: { kind, space_id, actor, target, day }. The database
// also calls it hourly with { kind: 'cleanup' } to remove deleted photo files.
//
// 1. Check the secret.
// 2. Find who to tell: your partner (or, for the daily nudge, the target person).
// 3. Respect their choices: per-kind switch, quiet hours, pause.
// 4. Send a content-free message to each of their phones; forget phones that are gone (404/410).
//
// Secrets: NOTIFY_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.

import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { json } from '../_shared/cors.ts';
import {
  parsePushPrefs,
  parseQuiet,
  pushMessage,
  PUSH_KINDS,
  shouldPush,
  type PushKind,
} from '../_shared/push-rules.ts';
import { drainStorageQueue } from '../_shared/storage-cleanup.ts';
import { buildPushRequest, type VapidKeys } from '../_shared/webpush.ts';

const url = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey =
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY') ?? '';
const secret = Deno.env.get('NOTIFY_SECRET') ?? '';
const vapid: VapidKeys = {
  publicKey: Deno.env.get('VAPID_PUBLIC_KEY') ?? '',
  privateKey: Deno.env.get('VAPID_PRIVATE_KEY') ?? '',
  subject: Deno.env.get('VAPID_SUBJECT') ?? '',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Compare without leaking how much of the secret matched. */
function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (!secret || !sameSecret(req.headers.get('x-tidepool-secret') ?? '', secret))
    return json({ error: 'forbidden' }, 403);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ error: 'bad_request' }, 400);
  }

  if (body['kind'] === 'cleanup') {
    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return json({ ok: true, filesRemoved: await drainStorageQueue(admin) });
  }

  if (!vapid.publicKey || !vapid.privateKey || !vapid.subject)
    return json({ error: 'not_configured' }, 500);
  const kind = body['kind'] as PushKind;
  const spaceId = body['space_id'];
  const actor = body['actor'];
  const target = body['target'];
  const day = body['day'];
  if (
    !PUSH_KINDS.includes(kind) ||
    typeof spaceId !== 'string' ||
    !UUID.test(spaceId) ||
    (actor !== null && (typeof actor !== 'string' || !UUID.test(actor))) ||
    (target !== null && (typeof target !== 'string' || !UUID.test(target))) ||
    (day !== null && (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)))
  )
    return json({ error: 'bad_request' }, 400);

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: space } = await admin
    .from('spaces')
    .select('status')
    .eq('id', spaceId)
    .maybeSingle();
  if (space?.status !== 'active') return json({ ok: true, sent: 0 });

  const { data: members } = await admin
    .from('space_members')
    .select('user_id')
    .eq('space_id', spaceId);
  const memberIds = (members ?? []).map((m: { user_id: string }) => m.user_id);
  const recipients =
    kind === 'nudge'
      ? memberIds.filter((id: string) => id === target)
      : memberIds.filter((id: string) => id !== actor);
  if (recipients.length === 0) return json({ ok: true, sent: 0 });

  const { data: profiles } = await admin
    .from('profiles')
    .select('user_id, display_name, avatar_id, timezone, notify_prefs, quiet_hours')
    .in('user_id', [...recipients, ...(typeof actor === 'string' ? [actor] : [])]);
  const byId = new Map(
    (profiles ?? []).map((p: { user_id: string }) => [p.user_id, p] as const),
  ) as Map<
    string,
    {
      user_id: string;
      display_name: string | null;
      avatar_id: string | null;
      timezone: string;
      notify_prefs: unknown;
      quiet_hours: unknown;
    }
  >;
  const sender = typeof actor === 'string' ? byId.get(actor) : undefined;

  const now = new Date();
  let sent = 0;
  let removed = 0;
  for (const userId of recipients) {
    const p = byId.get(userId);
    if (!p) continue;
    if (
      !shouldPush(kind, parsePushPrefs(p.notify_prefs), parseQuiet(p.quiet_hours), p.timezone, now)
    )
      continue;

    let yourTurn = true;
    if (kind === 'answer' && typeof day === 'string') {
      const { count } = await admin
        .from('prompt_answers')
        .select('id', { count: 'exact', head: true })
        .eq('space_id', spaceId)
        .eq('day', day)
        .eq('created_by', userId);
      yourTurn = (count ?? 0) === 0;
    }
    const message = pushMessage(
      kind,
      sender ? { avatarId: sender.avatar_id, displayName: sender.display_name } : null,
      yourTurn,
    );

    const { data: subs } = await admin
      .from('push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('user_id', userId);
    for (const sub of subs ?? []) {
      try {
        const { url: endpoint, init } = await buildPushRequest(
          sub,
          JSON.stringify(message),
          vapid,
          {
            // Hearts are worth little after a few hours; the rest can wait a day.
            ttl: kind === 'heart' ? 4 * 3600 : 24 * 3600,
            urgency: kind === 'heart' || kind === 'answer' ? 'high' : 'normal',
            topic: message.tag,
          },
        );
        const res = await fetch(endpoint, init);
        if (res.status === 404 || res.status === 410) {
          await admin.from('push_subscriptions').delete().eq('id', sub.id);
          removed++;
        } else if (res.ok) {
          await admin
            .from('push_subscriptions')
            .update({ last_ok_at: now.toISOString() })
            .eq('id', sub.id);
          sent++;
        } else {
          console.error('notify: push service refused', res.status);
        }
      } catch {
        console.error('notify: push failed');
      }
    }
  }
  return json({ ok: true, sent, removed });
});
