-- Hits and kisses: playful things you do to your partner's character on the beach. A table of
-- their own, because older app versions count every row in `pings` as a heart, and because a new
-- ping sends a phone notification and these never do.
create table public.pokes (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('hit', 'kiss')),
  created_at timestamptz not null default now(),
  -- When it played for the other person. Until then it waits for them.
  seen_at timestamptz,
  client_id uuid,
  unique (space_id, client_id)
);
create index on public.pokes (space_id, created_at) where seen_at is null;
create index on public.pokes (created_by);

revoke all on public.pokes from public, anon, authenticated;
grant select, insert on public.pokes to authenticated;
grant update (seen_at) on public.pokes to authenticated;

alter table public.pokes enable row level security;
create policy "members read pokes" on public.pokes
  for select to authenticated using (private.is_member(space_id));
create policy "members send pokes" on public.pokes
  for insert to authenticated
  with check (private.is_active_member(space_id) and created_by = (select auth.uid()));
create policy "receiver marks pokes seen" on public.pokes
  for update to authenticated
  using (private.is_member(space_id) and created_by <> (select auth.uid()))
  with check (private.is_member(space_id) and created_by <> (select auth.uid()));

create function private.poke_rules() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if private.is_client() then
      new.seen_at := null;
      perform private.check_rate('poke', 60, interval '10 minutes');
    end if;
  elsif new.seen_at is distinct from old.seen_at then
    new.seen_at := coalesce(old.seen_at, now());
  end if;
  return new;
end;
$$;

create trigger a_stamp before insert on public.pokes
  for each row execute function private.stamp_owner_and_space();
create trigger b_rules before insert or update on public.pokes
  for each row execute function private.poke_rules();

alter publication supabase_realtime add table public.pokes;

-- Someone who leaves takes theirs with them, even when they keep shared memories.
create function private.remove_left_pokes() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.pokes p where p.space_id = old.space_id and p.created_by = old.user_id;
  return null;
end;
$$;
create trigger remove_pokes after delete on public.space_members
  for each row execute function private.remove_left_pokes();

-- They're only for playing once: remove played ones after a day, and any that waited 30 days.
create function private.clean_pokes() returns void
language sql security definer set search_path = ''
as $$
  delete from public.pokes p
  where p.seen_at < now() - interval '1 day' or p.created_at < now() - interval '30 days';
$$;

revoke execute on function
  private.poke_rules(), private.remove_left_pokes(), private.clean_pokes()
  from public, anon, authenticated;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('tidepool-poke-cleanup', '41 3 * * *', 'select private.clean_pokes()');
exception when others then
  raise notice 'pg_cron not available; old pokes are not cleaned up: %', sqlerrm;
end;
$$;
