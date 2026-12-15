-- Phone push: database changes tell the `notify` Edge Function that something happened. The
-- message carries only ids and a kind (never answers, notes, titles or photos); the function
-- decides who to tell and what the lock-screen text says.

create extension if not exists pg_net with schema extensions;

-- Per-project settings that differ between local, staging and production. Set once after
-- deploying (see docs/RELEASE_READINESS.md):
--   insert into private.settings values
--     ('notify_url', 'https://<project>.supabase.co/functions/v1/notify'),
--     ('notify_secret', '<same value as the function's NOTIFY_SECRET>');
-- Without them, nothing is sent (local development and tests).
create table private.settings (
  key text primary key,
  value text not null
);
revoke all on private.settings from public, anon, authenticated;

create function private.post_notify(
  kind text,
  space uuid,
  actor uuid,
  target uuid default null,
  day date default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  fn_url text := (select s.value from private.settings s where s.key = 'notify_url');
  secret text := (select s.value from private.settings s where s.key = 'notify_secret');
begin
  if fn_url is null or secret is null then
    return;
  end if;
  perform net.http_post(
    url := fn_url,
    body := jsonb_build_object(
      'kind', kind, 'space_id', space, 'actor', actor, 'target', target, 'day', day
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-tidepool-secret', secret
    ),
    timeout_milliseconds := 5000
  );
exception when others then
  -- A notification must never undo the write that caused it.
  raise warning 'post_notify failed: %', sqlerrm;
end;
$$;
revoke execute on function private.post_notify(text, uuid, uuid, uuid, date) from public;

create function private.notify_on_insert() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.post_notify(
    tg_argv[0],
    new.space_id,
    new.created_by,
    null,
    -- Through JSON: not every table has a day column.
    (to_jsonb(new) ->> 'day')::date
  );
  return null;
end;
$$;

create trigger z_notify after insert on public.pings
  for each row execute function private.notify_on_insert('heart');
create trigger z_notify after insert on public.prompt_answers
  for each row execute function private.notify_on_insert('answer');
create trigger z_notify after insert on public.snapshots
  for each row execute function private.notify_on_insert('snap');
create trigger z_notify after insert on public.scrapbook_entries
  for each row execute function private.notify_on_insert('memory');

create function private.notify_bucket_done() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.post_notify('bucket', new.space_id, new.done_by);
  return null;
end;
$$;

create trigger z_notify after update on public.bucket_items
  for each row when (new.done and not old.done)
  execute function private.notify_bucket_done();

-- ---------------------------------------------------------------------------
-- Daily nudge (off by default): "Today's question is waiting" at a chosen local time, only for
-- people in an active space who haven't answered yet. Checked every 5 minutes.
-- ---------------------------------------------------------------------------

create function private.due_nudges(ts timestamptz default now())
returns table (user_id uuid, space_id uuid)
language sql stable security definer set search_path = ''
as $$
  select p.user_id, m.space_id
  from public.profiles p
  join public.space_members m on m.user_id = p.user_id
  join public.spaces s on s.id = m.space_id and s.status = 'active'
  where p.notify_prefs ->> 'nudgeAt' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    -- Minutes since the nudge time, wrapping at midnight; due within the 5-minute window.
    and mod(
      (extract(epoch from (ts at time zone p.timezone)::time)
        - extract(epoch from (p.notify_prefs ->> 'nudgeAt')::time))::int + 86400,
      86400
    ) < 300
    and not exists (
      select 1 from public.prompt_answers a
      where a.space_id = m.space_id
        and a.created_by = p.user_id
        and a.day = (ts at time zone s.home_timezone)::date
    )
$$;
revoke execute on function private.due_nudges(timestamptz) from public;

create function private.send_nudges() returns int
language plpgsql security definer set search_path = ''
as $$
declare
  r record;
  n int := 0;
begin
  for r in select * from private.due_nudges(now()) loop
    perform private.post_notify('nudge', r.space_id, null, r.user_id);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function private.send_nudges() from public;

-- Schedule it where pg_cron is available (it is on Supabase; skipped elsewhere).
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('tidepool-nudges', '*/5 * * * *', 'select private.send_nudges()');
exception when others then
  raise notice 'pg_cron not available; daily nudges are not scheduled: %', sqlerrm;
end;
$$;

-- Trigger and internal functions: nobody signed in (or anonymous) calls these directly.
revoke execute on function private.notify_on_insert() from public, anon, authenticated;
revoke execute on function private.notify_bucket_done() from public, anon, authenticated;
