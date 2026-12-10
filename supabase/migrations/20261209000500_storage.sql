-- Private photo buckets. Clients read through 1-hour signed URLs.
-- snapshots: {space_id}/{yyyy-mm-dd}/{user_id}.jpg and {user_id}_thumb.jpg
-- scrapbook: {space_id}/{entry_id}/{photo_id}.jpg and {photo_id}_thumb.jpg

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('snapshots', 'snapshots', false, 10485760, array['image/jpeg']),
  ('scrapbook', 'scrapbook', false, 10485760, array['image/jpeg'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Path checks live in functions so malformed names evaluate to false instead of erroring.

create function private.snapshot_object_writable(name text) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  parts text[] := string_to_array(name, '/');
  sid uuid := private.my_space_id();
  uid text := auth.uid()::text;
begin
  return sid is not null
    and cardinality(parts) = 3
    and parts[1] = sid::text
    and private.is_active_member(sid)
    and parts[2] = private.space_today(sid)::text
    and parts[3] in (uid || '.jpg', uid || '_thumb.jpg');
end;
$$;

-- Your own snapshot, or your partner's once you've snapped that day.
create function private.snapshot_object_readable(name text) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  parts text[] := string_to_array(name, '/');
  sid uuid := private.my_space_id();
  uid text := auth.uid()::text;
  d date;
begin
  if sid is null or cardinality(parts) <> 3 or parts[1] <> sid::text then
    return false;
  end if;
  if parts[3] in (uid || '.jpg', uid || '_thumb.jpg') then
    return true;
  end if;
  begin
    d := parts[2]::date;
  exception when others then
    return false;
  end;
  return private.has_snapped(sid, d);
end;
$$;

create function private.scrapbook_object_allowed(name text, write boolean) returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  parts text[] := string_to_array(name, '/');
  sid uuid := private.my_space_id();
begin
  return sid is not null
    and cardinality(parts) = 3
    and parts[1] = sid::text
    and (not write or private.is_active_member(sid));
end;
$$;

revoke execute on function
  private.snapshot_object_writable(text),
  private.snapshot_object_readable(text),
  private.scrapbook_object_allowed(text, boolean)
from public, anon;
grant execute on function
  private.snapshot_object_writable(text),
  private.snapshot_object_readable(text),
  private.scrapbook_object_allowed(text, boolean)
to authenticated, service_role;

create policy "snapshots insert own today" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'snapshots' and private.snapshot_object_writable(name));

create policy "snapshots read own or revealed" on storage.objects
  for select to authenticated
  using (bucket_id = 'snapshots' and private.snapshot_object_readable(name));

create policy "scrapbook insert members" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'scrapbook' and private.scrapbook_object_allowed(name, true));

create policy "scrapbook read members" on storage.objects
  for select to authenticated
  using (bucket_id = 'scrapbook' and private.scrapbook_object_allowed(name, false));

create policy "scrapbook delete members" on storage.objects
  for delete to authenticated
  using (bucket_id = 'scrapbook' and private.scrapbook_object_allowed(name, true));
