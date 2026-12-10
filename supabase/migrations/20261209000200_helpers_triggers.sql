-- Helper functions and triggers.
-- Helpers are plpgsql + SECURITY DEFINER + empty search_path. plpgsql (not plain SQL) so they are
-- never inlined into RLS policies, which would lose the definer context and recurse.

grant usage on schema private to service_role;
grant execute on function private.valid_tags(text[]) to service_role;

-- ---------------------------------------------------------------------------
-- Membership helpers
-- ---------------------------------------------------------------------------

create function private.my_space_id() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  return (select sm.space_id from public.space_members sm where sm.user_id = auth.uid());
end;
$$;

create function private.is_member(space uuid) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
begin
  return exists (
    select 1 from public.space_members sm
    where sm.space_id = space and sm.user_id = auth.uid()
  );
end;
$$;

-- Member of a space that has not been dissolved. Required for every write.
create function private.is_active_member(space uuid) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
begin
  return exists (
    select 1
    from public.space_members sm
    join public.spaces s on s.id = sm.space_id
    where sm.space_id = space and sm.user_id = auth.uid() and s.status = 'active'
  );
end;
$$;

-- True when `other` shares a space with the caller (used for profile visibility).
create function private.is_partner(other uuid) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
begin
  return exists (
    select 1
    from public.space_members a
    join public.space_members b on a.space_id = b.space_id
    where a.user_id = auth.uid() and b.user_id = other
  );
end;
$$;

-- The space's ritual day, by its home timezone and the server clock.
create function private.space_today(space uuid) returns date
language plpgsql stable security definer set search_path = ''
as $$
begin
  return (select (now() at time zone s.home_timezone)::date from public.spaces s where s.id = space);
end;
$$;

-- The caller's own submission exists. Used by the reveal policies (breaks self-reference recursion).
create function private.has_answered(space uuid, d date) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
begin
  return exists (
    select 1 from public.prompt_answers a
    where a.space_id = space and a.day = d and a.created_by = auth.uid()
  );
end;
$$;

create function private.has_snapped(space uuid, d date) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
begin
  return exists (
    select 1 from public.snapshots s
    where s.space_id = space and s.day = d and s.created_by = auth.uid()
  );
end;
$$;

-- Fixed-window rate limit per caller. Raises `rate_limited` when the window is full.
create function private.check_rate(bucket text, max_count int, per interval) returns void
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  uid uuid := auth.uid();
  secs double precision := extract(epoch from per);
  win timestamptz := to_timestamp(floor(extract(epoch from now()) / secs) * secs);
  n int;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  delete from private.rate_limits r
  where r.user_id = uid and r.bucket = check_rate.bucket and r.window_start < win - per;
  insert into private.rate_limits as r (user_id, bucket, window_start, count)
  values (uid, check_rate.bucket, win, 1)
  on conflict (user_id, bucket, window_start) do update set count = r.count + 1
  returning r.count into n;
  if n > max_count then
    raise exception 'rate_limited' using errcode = 'P0001', hint = 'Try again later.';
  end if;
end;
$$;

create function private.assert_timezone(tz text) returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if tz is null or not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = tz) then
    raise exception 'invalid_timezone' using errcode = '22023';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- Writes from clients (anon/authenticated) are server-stamped: identity and space come from the
-- JWT, never from the request body. Trusted server roles (postgres, service_role) may set them.
-- ---------------------------------------------------------------------------

create function private.is_client() returns boolean
language plpgsql stable set search_path = ''
as $$
begin
  return current_user in ('anon', 'authenticated');
end;
$$;

create function private.stamp_owner_and_space() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if private.is_client() then
    new.created_by := auth.uid();
    new.space_id := private.my_space_id();
  end if;
  return new;
end;
$$;

-- Answers and snapshots are always stamped with the space's current ritual day.
create function private.stamp_day() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if private.is_client() then
    new.day := private.space_today(new.space_id);
  end if;
  return new;
end;
$$;

-- Snapshot paths must match the storage layout {space}/{day}/{user}.jpg and ..._thumb.jpg.
create function private.check_snapshot_paths() returns trigger
language plpgsql set search_path = ''
as $$
declare
  base text := new.space_id::text || '/' || new.day::text || '/' || new.created_by::text;
begin
  if new.storage_path <> base || '.jpg' or new.thumb_path <> base || '_thumb.jpg' then
    raise exception 'invalid_storage_path' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- Scrapbook photos inherit the entry's space; paths must be {space}/{entry}/{photo}.jpg.
create function private.check_scrapbook_photo() returns trigger
language plpgsql set search_path = ''
as $$
declare
  entry_space uuid;
  base text;
begin
  select e.space_id into entry_space from public.scrapbook_entries e where e.id = new.entry_id;
  if tg_op = 'UPDATE' and (new.entry_id <> old.entry_id or new.space_id <> old.space_id) then
    raise exception 'immutable_column' using errcode = '22023';
  end if;
  if entry_space is null or entry_space <> new.space_id then
    raise exception 'entry_not_in_space' using errcode = '22023';
  end if;
  if tg_op = 'INSERT' and (
    select count(*) from public.scrapbook_photos p where p.entry_id = new.entry_id
  ) >= 20 then
    raise exception 'too_many_photos' using errcode = '22023';
  end if;
  base := new.space_id::text || '/' || new.entry_id::text || '/' || new.id::text;
  if new.storage_path <> base || '.jpg' or new.thumb_path <> base || '_thumb.jpg' then
    raise exception 'invalid_storage_path' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- Ownership columns never change after insert.
create function private.keep_ownership() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.id := old.id;
  new.space_id := old.space_id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  return new;
end;
$$;

create function private.touch_updated_at() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function private.ping_rate_limit() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if private.is_client() then
    perform private.check_rate('ping', 30, interval '10 minutes');
  end if;
  return new;
end;
$$;

-- done_at/done_by follow the done flag; linked scrapbook entry must be in the same space.
create function private.bucket_item_rules() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.done and (tg_op = 'INSERT' or not old.done) then
    new.done_at := now();
    new.done_by := coalesce(auth.uid(), new.done_by);
  elsif not new.done then
    new.done_at := null;
    new.done_by := null;
  elsif tg_op = 'UPDATE' then
    new.done_at := old.done_at;
    new.done_by := old.done_by;
  end if;
  if new.scrapbook_entry_id is not null and not exists (
    select 1 from public.scrapbook_entries e
    where e.id = new.scrapbook_entry_id and e.space_id = new.space_id
  ) then
    raise exception 'entry_not_in_space' using errcode = '22023';
  end if;
  return new;
end;
$$;

create function private.profile_rules() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if private.is_client() then
    new.user_id := case when tg_op = 'INSERT' then auth.uid() else old.user_id end;
  end if;
  perform private.assert_timezone(new.timezone);
  if tg_op = 'UPDATE' then
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Queue storage objects for removal when rows that own them are deleted.
create function private.queue_photo_deletion() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into private.storage_deletions (bucket_id, name)
  values (tg_argv[0], old.storage_path), (tg_argv[0], old.thumb_path)
  on conflict do nothing;
  return old;
end;
$$;

-- Insert stamping (order: names sort alphabetically, so 'a_' runs before 'b_').
create trigger a_stamp before insert on public.prompt_answers
  for each row execute function private.stamp_owner_and_space();
create trigger b_day before insert on public.prompt_answers
  for each row execute function private.stamp_day();

create trigger a_stamp before insert on public.snapshots
  for each row execute function private.stamp_owner_and_space();
create trigger b_day before insert on public.snapshots
  for each row execute function private.stamp_day();
create trigger c_paths before insert on public.snapshots
  for each row execute function private.check_snapshot_paths();

create trigger a_stamp before insert on public.pings
  for each row execute function private.stamp_owner_and_space();
create trigger b_rate before insert on public.pings
  for each row execute function private.ping_rate_limit();

create trigger a_stamp before insert on public.events
  for each row execute function private.stamp_owner_and_space();
create trigger a_stamp before insert on public.scrapbook_entries
  for each row execute function private.stamp_owner_and_space();
create trigger a_stamp before insert on public.bucket_items
  for each row execute function private.stamp_owner_and_space();

-- Photos take created_by from the JWT and space from the parent entry.
create function private.stamp_photo_owner() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if private.is_client() then
    new.created_by := auth.uid();
    new.space_id := private.my_space_id();
  end if;
  return new;
end;
$$;
create trigger a_stamp before insert on public.scrapbook_photos
  for each row execute function private.stamp_photo_owner();
create trigger b_rules before insert or update on public.scrapbook_photos
  for each row execute function private.check_scrapbook_photo();

create trigger b_rules before insert or update on public.bucket_items
  for each row execute function private.bucket_item_rules();

create trigger a_rules before insert or update on public.profiles
  for each row execute function private.profile_rules();

-- Updates keep ownership and bump updated_at.
create trigger a_keep before update on public.events
  for each row execute function private.keep_ownership();
create trigger z_touch before update on public.events
  for each row execute function private.touch_updated_at();
create trigger a_keep before update on public.scrapbook_entries
  for each row execute function private.keep_ownership();
create trigger z_touch before update on public.scrapbook_entries
  for each row execute function private.touch_updated_at();
create trigger a_keep before update on public.scrapbook_photos
  for each row execute function private.keep_ownership();
create trigger a_keep before update on public.bucket_items
  for each row execute function private.keep_ownership();
create trigger z_touch before update on public.bucket_items
  for each row execute function private.touch_updated_at();

create trigger queue_storage after delete on public.scrapbook_photos
  for each row execute function private.queue_photo_deletion('scrapbook');
create trigger queue_storage after delete on public.snapshots
  for each row execute function private.queue_photo_deletion('snapshots');

-- ---------------------------------------------------------------------------
-- Execute grants: helpers are callable only by signed-in users and trusted server roles.
-- ---------------------------------------------------------------------------

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
