-- Account deletion support.

-- A space is dissolved whenever a member row disappears: leaving, or an account being deleted
-- (auth.users cascade). The remaining partner keeps read-only access.
create function private.dissolve_space_on_member_delete() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.spaces s
  set status = 'dissolved', invite_code = null, invite_expires_at = null
  where s.id = old.space_id and s.status <> 'dissolved';
  return old;
end;
$$;

create trigger dissolve_on_member_delete after delete on public.space_members
  for each row execute function private.dissolve_space_on_member_delete();

revoke execute on function private.dissolve_space_on_member_delete() from public, anon;

-- Server-side cleanup job: claim queued storage paths (removed from the queue as they're
-- returned). Only the service role (Edge Functions) may call this.
create function public.take_storage_deletions(max_rows int default 500)
returns table (bucket_id text, name text)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  return query
  delete from private.storage_deletions d
  where d.id in (
    select q.id from private.storage_deletions q order by q.id limit max_rows for update skip locked
  )
  returning d.bucket_id, d.name;
end;
$$;

revoke execute on function public.take_storage_deletions(int) from public, anon, authenticated;
grant execute on function public.take_storage_deletions(int) to service_role;
