-- Pairing: invite codes, joining, the two-member cap, rate limits, profile visibility.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Test helpers (rolled back with the transaction).
create schema tests;
grant usage on schema tests to authenticated;
create table tests.vars (k text primary key, v text);
grant all on tests.vars to authenticated;
create function tests.new_user(name text) returns uuid language plpgsql as $$
declare uid uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    name || '@example.test', '', now(), '{}', '{}', now(), now());
  insert into tests.vars values (name, uid::text);
  return uid;
end $$;
create function tests.id(name text) returns uuid language sql stable as $$
  select v::uuid from tests.vars where k = name
$$;
create function tests.login(name text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', tests.id(name), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on all functions in schema tests to authenticated;

select tests.new_user('fish');
select tests.new_user('turtle');
select tests.new_user('crab');
select tests.new_user('dove');
select tests.new_user('eel');

insert into public.profiles (user_id, display_name, avatar_id, timezone) values
  (tests.id('fish'), 'Fish', 'fish', 'America/Los_Angeles'),
  (tests.id('turtle'), 'Turtle', 'turtle', 'America/New_York'),
  (tests.id('crab'), 'Crab', null, 'UTC');

-- Fish creates a space.
select tests.login('fish');
insert into tests.vars select 'code', invite_code from public.create_space('America/Los_Angeles');

select matches(
  (select v from tests.vars where k = 'code'), '^[A-HJ-NP-Z2-9]{8}$',
  'invite code is 8 unambiguous characters'
);
select throws_ok(
  $$ select * from public.create_space('UTC') $$, 'P0001', 'already_in_space',
  'cannot create a second space'
);
select is((select count(*) from public.spaces)::int, 1, 'creator sees their space');
select is((select count(*) from public.profiles)::int, 1, 'unpaired user sees only own profile');

-- A stranger with a wrong code gets nothing.
select tests.login('crab');
select ok(public.join_space('WRONGCOD') is null, 'wrong code returns null');
select is((select count(*) from public.spaces)::int, 0, 'non-member sees no spaces');

-- Turtle joins; the code is normalized (case, dashes).
select tests.login('turtle');
select ok(
  public.join_space(lower(left(v, 4)) || '-' || right(v, 4)) is not null, 'partner joins with the code'
) from tests.vars where k = 'code';
select is((select count(*) from public.space_members)::int, 2, 'partner sees both members');
select ok((select invite_code from public.spaces) is null, 'invite code is cleared after joining');
select is((select count(*) from public.profiles)::int, 2, 'partners see each other''s profiles');
select throws_ok(
  $$ select * from public.rotate_invite() $$, 'P0001', 'space_full',
  'cannot rotate the invite once paired'
);
update public.profiles set display_name = 'Hacked' where user_id = tests.id('fish');
select is(
  (select display_name from public.profiles where user_id = tests.id('fish')), 'Fish',
  'cannot edit partner profile'
);

-- The used code can't be reused, and a full space can't be joined even with a live code.
select tests.login('crab');
select ok(public.join_space(v) is null, 'used invite code cannot be reused')
from tests.vars where k = 'code';

reset role;
update public.spaces set invite_code = 'ZZZZZZZZ', invite_expires_at = now() + interval '1 hour'
where id = (select space_id from public.space_members where user_id = tests.id('fish'));

select tests.login('crab');
select ok(public.join_space('ZZZZZZZZ') is null, 'third user cannot join a full space');
select is((select count(*) from public.space_members)::int, 0, 'third user sees no members');
select is((select count(*) from public.profiles)::int, 1, 'third user sees only own profile');

-- Crab has used 3 attempts; the 6th within 15 minutes is refused.
select ok(public.join_space('AAAAAAAA') is null, 'attempt 4');
select ok(public.join_space('BBBBBBBB') is null, 'attempt 5');
select throws_ok(
  $$ select public.join_space('CCCCCCCC') $$, 'P0001', 'rate_limited',
  'join attempts are rate limited'
);

-- Expired codes don't work.
select tests.login('dove');
insert into tests.vars select 'dove_code', invite_code from public.create_space('UTC');
reset role;
update public.spaces set invite_expires_at = now() - interval '1 minute'
where invite_code = (select v from tests.vars where k = 'dove_code');
select tests.login('eel');
select ok(public.join_space(v) is null, 'expired code returns null')
from tests.vars where k = 'dove_code';

-- Dove (alone) can rotate the code.
select tests.login('dove');
select ok((select invite_code from public.rotate_invite()) is not null, 'solo member can rotate the invite');

-- Timezones are validated.
select tests.login('eel');
select throws_ok(
  $$ select * from public.create_space('Mars/Olympus_Mons') $$, '22023', 'invalid_timezone',
  'invalid timezone is rejected'
);
select throws_ok(
  $$ insert into public.profiles (user_id, display_name, timezone)
     values (gen_random_uuid(), 'Eel', 'Not/AZone') $$,
  '22023', 'invalid_timezone', 'profile timezone is validated'
);
select lives_ok(
  $$ insert into public.profiles (user_id, display_name, timezone, lat, lon)
     values (gen_random_uuid(), 'Eel', 'Europe/London', 51.50735, -0.12776) $$,
  'profile insert stamps own user id even if another is sent'
);
select results_eq(
  $$ select user_id, lat, lon from public.profiles where user_id = tests.id('eel') $$,
  $$ values (tests.id('eel'), 51.51::numeric, -0.13::numeric) $$,
  'profile belongs to the caller and coordinates are rounded'
);

reset role;
select * from finish();
rollback;
