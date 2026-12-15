-- Fixes from a review before the first release.

-- ---------------------------------------------------------------------------
-- 1. An answer written offline names the day of the question it answers. If that day has ended
--    by the time it arrives, refuse it instead of filing it under a newer question.
--    1970-01-01 (what the app sends when online) still means "today".
-- ---------------------------------------------------------------------------

create or replace function private.stamp_day() returns trigger
language plpgsql set search_path = ''
as $$
declare
  today date;
begin
  if private.is_client() then
    today := private.space_today(new.space_id);
    if tg_table_name = 'prompt_answers'
      and new.day is not null
      and new.day <> date '1970-01-01'
      and new.day <> today then
      raise exception 'stale_day' using errcode = '22023';
    end if;
    new.day := today;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Tell both members that today's answers or snapshots changed. Realtime applies RLS per
--    listener, so the partner's own row stays invisible until the reveal; this bump on the
--    shared daily_prompts row is the content-free "something changed" signal.
-- ---------------------------------------------------------------------------

alter table public.daily_prompts add column activity_at timestamptz;

create function private.bump_daily_activity() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.daily_prompts
  set activity_at = now()
  where space_id = new.space_id and day = new.day;
  return null;
end;
$$;
revoke execute on function private.bump_daily_activity() from public, anon, authenticated;

create trigger y_activity after insert on public.prompt_answers
  for each row execute function private.bump_daily_activity();
create trigger y_activity after insert on public.snapshots
  for each row execute function private.bump_daily_activity();

-- ---------------------------------------------------------------------------
-- 3. Phone notifications: a phone's push endpoint belongs to whoever signed in on it last.
--    Without this, the next person can't turn notifications on (the old row is someone else's
--    and RLS hides it), and the previous person keeps getting notified.
-- ---------------------------------------------------------------------------

create function public.save_push_subscription(
  sub_endpoint text,
  sub_p256dh text,
  sub_auth text,
  sub_user_agent text default null
) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  insert into public.push_subscriptions as s (user_id, endpoint, p256dh, auth, user_agent)
  values (me, sub_endpoint, sub_p256dh, sub_auth, left(sub_user_agent, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        user_agent = excluded.user_agent,
        created_at = case when s.user_id = excluded.user_id then s.created_at else now() end,
        last_ok_at = case when s.user_id = excluded.user_id then s.last_ok_at else null end;
end;
$$;
revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Remove deleted photo files every hour. Leaving a space (or deleting an entry) queues its
--    files; until now only account deletion removed them. The `notify` function does the
--    removal, since SQL can't delete storage objects.
-- ---------------------------------------------------------------------------

create function private.request_storage_cleanup() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  fn_url text := (select s.value from private.settings s where s.key = 'notify_url');
  secret text := (select s.value from private.settings s where s.key = 'notify_secret');
begin
  if fn_url is null or secret is null
    or not exists (select 1 from private.storage_deletions) then
    return;
  end if;
  perform net.http_post(
    url := fn_url,
    body := jsonb_build_object('kind', 'cleanup'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-tidepool-secret', secret
    ),
    timeout_milliseconds := 30000
  );
end;
$$;
revoke execute on function private.request_storage_cleanup() from public, anon, authenticated;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('tidepool-storage-cleanup', '17 * * * *',
    'select private.request_storage_cleanup()');
exception when others then
  raise notice 'pg_cron not available; photo cleanup is not scheduled: %', sqlerrm;
end;
$$;
