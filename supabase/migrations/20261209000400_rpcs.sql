-- Client-callable RPCs. SECURITY DEFINER, so each one checks the caller itself.
-- Errors raise a short code as the message (e.g. 'already_in_space'); the client maps codes to text.

-- 8 characters from an unambiguous 32-letter alphabet (no 0/O/1/I), using the random bytes of a
-- v4 UUID (bytes 0-5, 7 and 9 are fully random; 256 % 32 = 0, so no modulo bias).
create function private.new_invite_code() returns text
language plpgsql volatile set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea := uuid_send(gen_random_uuid());
  i int;
  code text := '';
begin
  foreach i in array array[0, 1, 2, 3, 4, 5, 7, 9] loop
    code := code || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return code;
end;
$$;

create function private.require_user() returns uuid
language plpgsql stable set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  return uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pairing
-- ---------------------------------------------------------------------------

create function public.create_space(tz text default 'America/Los_Angeles')
returns table (space_id uuid, invite_code text, invite_expires_at timestamptz)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  uid uuid := private.require_user();
  new_id uuid;
  new_code text;
  expires timestamptz := now() + interval '48 hours';
begin
  if exists (select 1 from public.space_members m where m.user_id = uid) then
    raise exception 'already_in_space' using errcode = 'P0001';
  end if;
  perform private.assert_timezone(tz);
  loop
    new_code := private.new_invite_code();
    begin
      insert into public.spaces as s (home_timezone, invite_code, invite_expires_at)
      values (tz, new_code, expires)
      returning s.id into new_id;
      exit;
    exception when unique_violation then
      -- Code collision: try another.
    end;
  end loop;
  insert into public.space_members as m (space_id, user_id) values (new_id, uid);
  return query select new_id, new_code, expires;
end;
$$;

-- Returns the joined space id, or NULL when the code is wrong, expired or the space is full.
-- (Returning instead of raising keeps the rate-limit counter: a raise would roll it back.)
create function public.join_space(code text) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  normalized text := upper(regexp_replace(coalesce(code, ''), '[^A-Za-z0-9]', '', 'g'));
  sp public.spaces%rowtype;
  n int;
begin
  if exists (select 1 from public.space_members m where m.user_id = uid) then
    raise exception 'already_in_space' using errcode = 'P0001';
  end if;
  perform private.check_rate('join', 5, interval '15 minutes');

  select s.* into sp
  from public.spaces s
  where s.invite_code = normalized and s.status = 'active'
  for update;

  if not found or sp.invite_expires_at is null or sp.invite_expires_at < now() then
    return null;
  end if;

  select count(*) into n from public.space_members m where m.space_id = sp.id;
  if n >= sp.max_members then
    return null;
  end if;

  insert into public.space_members as m (space_id, user_id) values (sp.id, uid);
  -- Single use: the code is cleared as soon as someone joins.
  update public.spaces s set invite_code = null, invite_expires_at = null where s.id = sp.id;
  return sp.id;
end;
$$;

-- New invite code; only while you're alone in an active space.
create function public.rotate_invite()
returns table (invite_code text, invite_expires_at timestamptz)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  uid uuid := private.require_user();
  sid uuid;
  st text;
  new_code text;
  expires timestamptz := now() + interval '48 hours';
begin
  select s.id, s.status into sid, st
  from public.spaces s
  join public.space_members m on m.space_id = s.id
  where m.user_id = uid
  for update of s;
  if sid is null then
    raise exception 'no_space' using errcode = 'P0001';
  end if;
  if st <> 'active' or (select count(*) from public.space_members m where m.space_id = sid) <> 1 then
    raise exception 'space_full' using errcode = 'P0001';
  end if;
  loop
    new_code := private.new_invite_code();
    begin
      update public.spaces s set invite_code = new_code, invite_expires_at = expires
      where s.id = sid;
      exit;
    exception when unique_violation then
    end;
  end loop;
  return query select new_code, expires;
end;
$$;

-- Leave immediately and one-sidedly. The space is dissolved: the remaining partner keeps
-- read-only access. Unless keep_shared is true, everything the leaver created is deleted
-- (photos are queued for storage removal by triggers).
create function public.leave_space(keep_shared boolean default false) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  sid uuid;
begin
  select m.space_id into sid from public.space_members m where m.user_id = uid;
  if sid is null then
    raise exception 'no_space' using errcode = 'P0001';
  end if;

  if not coalesce(keep_shared, false) then
    delete from public.scrapbook_photos p where p.space_id = sid and p.created_by = uid;
    delete from public.scrapbook_entries e where e.space_id = sid and e.created_by = uid;
    delete from public.prompt_answers a where a.space_id = sid and a.created_by = uid;
    delete from public.snapshots s where s.space_id = sid and s.created_by = uid;
    delete from public.pings p where p.space_id = sid and p.created_by = uid;
    delete from public.events e where e.space_id = sid and e.created_by = uid;
    delete from public.bucket_items b where b.space_id = sid and b.created_by = uid;
  end if;

  delete from public.space_members m where m.space_id = sid and m.user_id = uid;
  update public.spaces s
  set status = 'dissolved', invite_code = null, invite_expires_at = null
  where s.id = sid;
end;
$$;

-- ---------------------------------------------------------------------------
-- Today
-- ---------------------------------------------------------------------------

-- Today's prompt (created on first call; concurrent callers get the same one) plus both
-- partners' submissions, with the partner's hidden until you've submitted your own.
create function public.get_or_create_today() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  sp public.spaces%rowtype;
  d date;
  pid int;
  prompt jsonb;
  my_answer jsonb;
  partner_answer jsonb;
  my_snapshot jsonb;
  partner_snapshot jsonb;
begin
  select s.* into sp
  from public.spaces s
  join public.space_members m on m.space_id = s.id
  where m.user_id = uid;
  if not found then
    raise exception 'no_space' using errcode = 'P0001';
  end if;

  d := (now() at time zone sp.home_timezone)::date;

  select dp.prompt_id into pid from public.daily_prompts dp where dp.space_id = sp.id and dp.day = d;

  if pid is null and sp.status = 'active' then
    -- Least-used active prompt in this space, random among ties: no repeats until the bank runs out.
    select p.id into pid
    from public.prompts p
    left join public.daily_prompts used on used.prompt_id = p.id and used.space_id = sp.id
    where p.active
    group by p.id
    order by count(used.day), random()
    limit 1;

    if pid is not null then
      insert into public.daily_prompts as dp (space_id, day, prompt_id)
      values (sp.id, d, pid)
      on conflict do nothing;
      select dp.prompt_id into pid
      from public.daily_prompts dp
      where dp.space_id = sp.id and dp.day = d;
    end if;
  end if;

  select jsonb_build_object('id', p.id, 'text', p.text, 'category', p.category) into prompt
  from public.prompts p where p.id = pid;

  select jsonb_build_object('id', a.id, 'body', a.body, 'created_by', a.created_by,
                            'created_at', a.created_at)
  into my_answer
  from public.prompt_answers a
  where a.space_id = sp.id and a.day = d and a.created_by = uid;

  if my_answer is not null then
    select jsonb_build_object('id', a.id, 'body', a.body, 'created_by', a.created_by,
                              'created_at', a.created_at)
    into partner_answer
    from public.prompt_answers a
    where a.space_id = sp.id and a.day = d and a.created_by <> uid;
  end if;

  select jsonb_build_object('id', s.id, 'storage_path', s.storage_path, 'thumb_path', s.thumb_path,
                            'width', s.width, 'height', s.height, 'created_by', s.created_by,
                            'created_at', s.created_at)
  into my_snapshot
  from public.snapshots s
  where s.space_id = sp.id and s.day = d and s.created_by = uid;

  if my_snapshot is not null then
    select jsonb_build_object('id', s.id, 'storage_path', s.storage_path,
                              'thumb_path', s.thumb_path, 'width', s.width, 'height', s.height,
                              'created_by', s.created_by, 'created_at', s.created_at)
    into partner_snapshot
    from public.snapshots s
    where s.space_id = sp.id and s.day = d and s.created_by <> uid;
  end if;

  return jsonb_build_object(
    'day', d,
    'prompt', prompt,
    'my_answer', my_answer,
    'partner_answer', partner_answer,
    -- Whether (not what) the partner submitted is shown, matching the notification copy.
    'partner_answered', exists (
      select 1 from public.prompt_answers a
      where a.space_id = sp.id and a.day = d and a.created_by <> uid
    ),
    'my_snapshot', my_snapshot,
    'partner_snapshot', partner_snapshot,
    'partner_snapped', exists (
      select 1 from public.snapshots s
      where s.space_id = sp.id and s.day = d and s.created_by <> uid
    ),
    'rollover_at', ((d + 1)::timestamp at time zone sp.home_timezone),
    'server_now', now(),
    'space_status', sp.status
  );
end;
$$;

-- Bytes used by this space's photos.
create function public.get_storage_usage() returns bigint
language plpgsql stable security definer set search_path = ''
as $$
declare
  sid uuid := private.my_space_id();
begin
  perform private.require_user();
  if sid is null then
    return 0;
  end if;
  return coalesce((
    select sum((o.metadata ->> 'size')::bigint)
    from storage.objects o
    where o.bucket_id in ('snapshots', 'scrapbook')
      and (storage.foldername(o.name))[1] = sid::text
  ), 0);
end;
$$;

revoke execute on function
  public.create_space(text),
  public.join_space(text),
  public.rotate_invite(),
  public.leave_space(boolean),
  public.get_or_create_today(),
  public.get_storage_usage()
from public, anon;

grant execute on function
  public.create_space(text),
  public.join_space(text),
  public.rotate_invite(),
  public.leave_space(boolean),
  public.get_or_create_today(),
  public.get_storage_usage()
to authenticated;

revoke execute on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;
