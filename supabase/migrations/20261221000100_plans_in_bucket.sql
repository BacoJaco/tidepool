-- Plans and bucket-list ideas are one list: an idea with a date is a plan.
alter table public.bucket_items add column due_at timestamptz;

-- Move the existing plans over. The plan's id becomes the client id, so none can land twice.
insert into public.bucket_items
  (space_id, created_by, title, category, due_at, created_at, client_id)
select e.space_id, e.created_by, e.title,
  case e.kind
    when 'visit' then 'next-visit'
    when 'call' then 'video-date'
    when 'date' then 'video-date'
    else 'someday'
  end,
  e.starts_at, e.created_at, e.id
from public.events e
on conflict (space_id, client_id) do nothing;

delete from public.events e
where exists (
  select 1 from public.bucket_items b where b.space_id = e.space_id and b.client_id = e.id
);

-- The empty table stays because older app versions still read it. They can't add to it any more:
-- a plan saved there would never show up in the new list.
revoke insert, update, delete on public.events from authenticated;
