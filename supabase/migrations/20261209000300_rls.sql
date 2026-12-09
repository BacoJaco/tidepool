-- Row-level security. Deny by default: RLS is on for every public table and only the policies
-- below grant access. `(select auth.uid())` is evaluated once per statement, not per row.

alter table public.spaces enable row level security;
alter table public.space_members enable row level security;
alter table public.avatars enable row level security;
alter table public.profiles enable row level security;
alter table public.prompts enable row level security;
alter table public.daily_prompts enable row level security;
alter table public.prompt_answers enable row level security;
alter table public.snapshots enable row level security;
alter table public.pings enable row level security;
alter table public.events enable row level security;
alter table public.scrapbook_entries enable row level security;
alter table public.scrapbook_photos enable row level security;
alter table public.bucket_items enable row level security;
alter table public.push_subscriptions enable row level security;

-- Spaces and membership: read if you're a member. All changes go through RPCs.
create policy "members read space" on public.spaces
  for select to authenticated using (private.is_member(id));

create policy "members read membership" on public.space_members
  for select to authenticated using (private.is_member(space_id));

-- Catalogs.
create policy "signed-in read avatars" on public.avatars
  for select to authenticated using (true);

create policy "signed-in read prompts" on public.prompts
  for select to authenticated using (true);

-- Profiles: yourself, or someone who shares your space.
create policy "read own or partner profile" on public.profiles
  for select to authenticated
  using (user_id = (select auth.uid()) or private.is_partner(user_id));

create policy "insert own profile" on public.profiles
  for insert to authenticated with check (user_id = (select auth.uid()));

create policy "update own profile" on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Daily prompt: read-only for members (created by get_or_create_today).
create policy "members read daily prompt" on public.daily_prompts
  for select to authenticated using (private.is_member(space_id));

-- Blind reveal: your own answer always; your partner's only once you've answered that day.
create policy "read own or revealed answers" on public.prompt_answers
  for select to authenticated
  using (
    private.is_member(space_id)
    and (created_by = (select auth.uid()) or private.has_answered(space_id, day))
  );

create policy "insert own answer" on public.prompt_answers
  for insert to authenticated
  with check (private.is_active_member(space_id) and created_by = (select auth.uid()));

create policy "read own or revealed snapshots" on public.snapshots
  for select to authenticated
  using (
    private.is_member(space_id)
    and (created_by = (select auth.uid()) or private.has_snapped(space_id, day))
  );

create policy "insert own snapshot" on public.snapshots
  for insert to authenticated
  with check (private.is_active_member(space_id) and created_by = (select auth.uid()));

-- Pings.
create policy "members read pings" on public.pings
  for select to authenticated using (private.is_member(space_id));

create policy "members send pings" on public.pings
  for insert to authenticated
  with check (private.is_active_member(space_id) and created_by = (select auth.uid()));

-- Shared tables: members read; members of an active space write.
create policy "members read events" on public.events
  for select to authenticated using (private.is_member(space_id));
create policy "members insert events" on public.events
  for insert to authenticated with check (private.is_active_member(space_id));
create policy "members update events" on public.events
  for update to authenticated
  using (private.is_active_member(space_id)) with check (private.is_active_member(space_id));
create policy "members delete events" on public.events
  for delete to authenticated using (private.is_active_member(space_id));

create policy "members read scrapbook" on public.scrapbook_entries
  for select to authenticated using (private.is_member(space_id));
create policy "members insert scrapbook" on public.scrapbook_entries
  for insert to authenticated with check (private.is_active_member(space_id));
create policy "members update scrapbook" on public.scrapbook_entries
  for update to authenticated
  using (private.is_active_member(space_id)) with check (private.is_active_member(space_id));
create policy "members delete scrapbook" on public.scrapbook_entries
  for delete to authenticated using (private.is_active_member(space_id));

create policy "members read photos" on public.scrapbook_photos
  for select to authenticated using (private.is_member(space_id));
create policy "members insert photos" on public.scrapbook_photos
  for insert to authenticated with check (private.is_active_member(space_id));
create policy "members update photos" on public.scrapbook_photos
  for update to authenticated
  using (private.is_active_member(space_id)) with check (private.is_active_member(space_id));
create policy "members delete photos" on public.scrapbook_photos
  for delete to authenticated using (private.is_active_member(space_id));

create policy "members read bucket" on public.bucket_items
  for select to authenticated using (private.is_member(space_id));
create policy "members insert bucket" on public.bucket_items
  for insert to authenticated with check (private.is_active_member(space_id));
create policy "members update bucket" on public.bucket_items
  for update to authenticated
  using (private.is_active_member(space_id)) with check (private.is_active_member(space_id));
create policy "members delete bucket" on public.bucket_items
  for delete to authenticated using (private.is_active_member(space_id));

-- Push subscriptions: your own only.
create policy "own push subscriptions" on public.push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
