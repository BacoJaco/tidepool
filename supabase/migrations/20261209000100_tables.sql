-- Tables for Tidepool. Every content row is scoped to a space (a couple).
-- The `private` schema holds helpers and internal tables and is NOT exposed through the API.

create schema if not exists private;
revoke all on schema private from public;
-- RLS policies call private.* helpers as the requesting role, so it needs USAGE (but no table access).
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- Spaces and membership
-- ---------------------------------------------------------------------------

create table public.spaces (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  home_timezone text not null default 'America/Los_Angeles',
  max_members int not null default 2 check (max_members = 2),
  invite_code text unique,
  invite_expires_at timestamptz,
  status text not null default 'active' check (status in ('active', 'dissolved'))
);

create table public.space_members (
  space_id uuid not null references public.spaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (space_id, user_id),
  -- A user belongs to at most one space.
  unique (user_id)
);

-- ---------------------------------------------------------------------------
-- Profiles and catalogs
-- ---------------------------------------------------------------------------

create table public.avatars (
  id text primary key,
  label text not null,
  default_theme text not null
);

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  avatar_id text references public.avatars (id),
  timezone text not null,
  city_label text check (char_length(city_label) <= 80),
  -- numeric(5,2) rounds to ~1 km on write (privacy: coordinates are only used for weather).
  lat numeric(5, 2) check (lat between -90 and 90),
  lon numeric(5, 2) check (lon between -180 and 180),
  sleep_start time,
  sleep_end time,
  temp_unit text not null default 'F' check (temp_unit in ('F', 'C')),
  theme jsonb not null default '{}',
  notify_prefs jsonb not null default '{}',
  quiet_hours jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.prompts (
  id int generated always as identity primary key,
  text text not null unique check (char_length(text) between 1 and 300),
  category text not null
    check (category in ('fun', 'deep', 'nostalgic', 'future', 'would-you-rather', 'silly')),
  active boolean not null default true
);

-- ---------------------------------------------------------------------------
-- Daily rituals
-- ---------------------------------------------------------------------------

create table public.daily_prompts (
  space_id uuid not null references public.spaces (id) on delete cascade,
  day date not null,
  prompt_id int not null references public.prompts (id),
  created_at timestamptz not null default now(),
  primary key (space_id, day)
);

create table public.prompt_answers (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  day date not null,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now(),
  client_id uuid,
  unique (space_id, day, created_by),
  unique (space_id, client_id)
);

create table public.snapshots (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  day date not null,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  storage_path text not null,
  thumb_path text not null,
  width int not null check (width > 0),
  height int not null check (height > 0),
  created_at timestamptz not null default now(),
  client_id uuid,
  unique (space_id, day, created_by),
  unique (space_id, client_id)
);

create table public.pings (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null default 'heart' check (kind in ('heart')),
  created_at timestamptz not null default now(),
  client_id uuid,
  unique (space_id, client_id)
);

-- ---------------------------------------------------------------------------
-- Shared planning and memories
-- ---------------------------------------------------------------------------

create table public.events (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  starts_at timestamptz not null,
  kind text not null default 'other' check (kind in ('visit', 'call', 'date', 'other')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function private.valid_tags(tags text[]) returns boolean
language sql immutable set search_path = ''
as $$
  select cardinality(tags) <= 8
    and coalesce((select bool_and(t ~ '^[a-z0-9-]{1,24}$') from unnest(tags) as t), true)
$$;

create table public.scrapbook_entries (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  happened_on date not null,
  title text check (char_length(title) <= 120),
  note text check (char_length(note) <= 5000),
  tags text[] not null default '{}' check (private.valid_tags(tags)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  client_id uuid,
  unique (space_id, client_id)
);

create table public.scrapbook_photos (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.scrapbook_entries (id) on delete cascade,
  space_id uuid not null references public.spaces (id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  storage_path text not null,
  thumb_path text not null,
  width int not null check (width > 0),
  height int not null check (height > 0),
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table public.bucket_items (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  note text check (char_length(note) <= 2000),
  category text not null default 'someday'
    check (category in ('video-date', 'next-visit', 'minecraft', 'someday')),
  done boolean not null default false,
  done_at timestamptz,
  done_by uuid references auth.users (id) on delete set null,
  scrapbook_entry_id uuid references public.scrapbook_entries (id) on delete set null,
  sort double precision not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  client_id uuid,
  unique (space_id, client_id)
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%'),
  p256dh text not null,
  auth text not null,
  user_agent text check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Internal tables
-- ---------------------------------------------------------------------------

create table private.rate_limits (
  user_id uuid not null references auth.users (id) on delete cascade,
  bucket text not null,
  window_start timestamptz not null,
  count int not null default 0,
  primary key (user_id, bucket, window_start)
);

-- Storage objects can't be deleted with SQL; rows here are removed through the Storage API
-- by a server-side job (service role).
create table private.storage_deletions (
  id bigint generated always as identity primary key,
  bucket_id text not null,
  name text not null,
  queued_at timestamptz not null default now(),
  unique (bucket_id, name)
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------

create index on public.prompt_answers (space_id, day);
create index on public.snapshots (space_id, day);
create index on public.pings (space_id, created_at);
create index on public.events (space_id, starts_at);
create index on public.scrapbook_entries (space_id, happened_on);
create index on public.scrapbook_photos (entry_id, sort);
create index on public.scrapbook_photos (space_id);
create index on public.bucket_items (space_id, category, sort);
create index on public.push_subscriptions (user_id);

-- ---------------------------------------------------------------------------
-- Grants: deny anon everything; authenticated gets table access gated by RLS.
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke execute on functions from anon;
alter default privileges for role postgres in schema public revoke execute on functions from public;

grant select, insert, update, delete on all tables in schema public to authenticated;
-- Catalogs are read-only for clients.
revoke insert, update, delete on public.avatars, public.prompts from authenticated;
-- These change only through RPCs.
revoke insert, update, delete on public.spaces, public.space_members, public.daily_prompts
  from authenticated;
-- Answers and snapshots are immutable.
revoke update on public.prompt_answers, public.snapshots, public.pings from authenticated;

revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on function private.valid_tags(text[]) from public;
grant execute on function private.valid_tags(text[]) to authenticated;
