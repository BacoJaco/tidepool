-- Database changes tell the notify function what happened, with no content, and nudges.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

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
-- Requests queued for the notify function, as JSON bodies.
create function tests.sent() returns setof jsonb language sql as $$
  select convert_from(body, 'utf8')::jsonb from net.http_request_queue order by id
$$;
grant execute on all functions in schema tests to authenticated;

select tests.new_user('fish');
select tests.new_user('turtle');
insert into public.profiles (user_id, display_name, avatar_id, timezone) values
  (tests.id('fish'), 'Fish', 'fish', 'America/Los_Angeles'),
  (tests.id('turtle'), 'Turtle', 'turtle', 'Europe/London');
with s as (insert into public.spaces (home_timezone) values ('America/Los_Angeles') returning id)
insert into tests.vars select 'space', id::text from s;
insert into public.space_members (space_id, user_id) values
  (tests.id('space'), tests.id('fish')),
  (tests.id('space'), tests.id('turtle'));
delete from net.http_request_queue;

-- Not configured (local development): writes work and nothing is sent.
select tests.login('fish');
insert into public.pings (kind) values ('heart');
reset role;
select is((select count(*) from tests.sent())::int, 0, 'nothing is sent until configured');

insert into private.settings values
  ('notify_url', 'https://example.test/functions/v1/notify'),
  ('notify_secret', 'test-secret');

select tests.login('fish');
insert into public.pings (kind) values ('heart');
reset role;
select is(
  (select b from tests.sent() b),
  jsonb_build_object('kind', 'heart', 'space_id', tests.id('space'), 'actor', tests.id('fish'),
    'target', null, 'day', null),
  'a heart sends only its kind, space and sender'
);
select is(
  (select headers ->> 'x-tidepool-secret' from net.http_request_queue),
  'test-secret', 'the request carries the shared secret'
);
delete from net.http_request_queue;

-- An answer: the day goes along (so the function can say "your turn"), the text never does.
select tests.login('turtle');
select public.get_or_create_today();
insert into public.prompt_answers (body) values ('a very private answer');
reset role;
select is((select b ->> 'kind' from tests.sent() b), 'answer', 'an answer notifies');
select is(
  (select b ->> 'day' from tests.sent() b),
  private.space_today(tests.id('space'))::text, 'with the day'
);
select ok(
  (select bool_and(b::text not like '%private answer%') from tests.sent() b),
  'and never the answer itself'
);
delete from net.http_request_queue;

-- A bucket item notifies once, when it is checked off (by whoever checked it).
select tests.login('fish');
insert into public.bucket_items (title) values ('Secret plan');
update public.bucket_items set note = 'edited';
reset role;
select is((select count(*) from tests.sent())::int, 0, 'adding or editing an item is quiet');
select tests.login('turtle');
update public.bucket_items set done = true;
update public.bucket_items set note = 'still done';
reset role;
select is(
  (select array_agg(b ->> 'kind') from tests.sent() b), array['bucket'],
  'checking it off notifies once'
);
select is((select b ->> 'actor' from tests.sent() b), tests.id('turtle')::text, 'from the checker');
select ok(
  (select bool_and(b::text not like '%Secret plan%') from tests.sent() b),
  'without the title'
);
delete from net.http_request_queue;

-- Nothing for anyone signed in to call directly.
select tests.login('fish');
select throws_ok(
  $$ select private.post_notify('heart', gen_random_uuid(), gen_random_uuid()) $$,
  '42501', null, 'clients cannot send notifications themselves'
);
select throws_ok($$ select private.send_nudges() $$, '42501', null, 'or trigger nudges');
reset role;

-- Daily nudge: due within five minutes after the chosen local time, unless already answered.
update public.profiles set notify_prefs = jsonb_build_object('nudgeAt', '19:00')
where user_id = tests.id('fish');
select is(
  (select array_agg(user_id) from private.due_nudges('2026-12-14 19:02 America/Los_Angeles')),
  array[tests.id('fish')], 'due two minutes after 19:00 local'
);
select is(
  (select count(*) from private.due_nudges('2026-12-14 19:06 America/Los_Angeles'))::int, 0,
  'not after the window'
);
select is(
  (select count(*) from private.due_nudges('2026-12-14 18:59 America/Los_Angeles'))::int, 0,
  'not before it'
);
update public.profiles set notify_prefs = jsonb_build_object('nudgeAt', '23:58')
where user_id = tests.id('fish');
select is(
  (select count(*) from private.due_nudges('2026-12-15 00:01 America/Los_Angeles'))::int, 1,
  'the window wraps past midnight'
);
insert into public.prompt_answers (space_id, day, created_by, body)
values (tests.id('space'), '2026-12-15', tests.id('fish'), 'done');
select is(
  (select count(*) from private.due_nudges('2026-12-15 00:01 America/Los_Angeles'))::int, 0,
  'no nudge once answered'
);
select is(
  (select count(*) from private.due_nudges('2026-12-15 08:00 Europe/London'))::int, 0,
  'people without a nudge time are never nudged'
);

select * from finish();
rollback;
