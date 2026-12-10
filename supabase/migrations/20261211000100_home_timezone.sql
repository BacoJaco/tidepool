-- Either member of an active space can change where the shared day (and the daily question)
-- rolls over. Today's question stays; the next one arrives at midnight in the new timezone.

create function public.set_home_timezone(tz text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  sid uuid;
begin
  perform private.assert_timezone(tz);
  select m.space_id into sid
  from public.space_members m
  join public.spaces s on s.id = m.space_id
  where m.user_id = uid and s.status = 'active';
  if sid is null then
    raise exception 'no_space' using errcode = 'P0001';
  end if;
  update public.spaces set home_timezone = tz where id = sid;
end;
$$;

revoke execute on function public.set_home_timezone(text) from public, anon;
grant execute on function public.set_home_timezone(text) to authenticated;
