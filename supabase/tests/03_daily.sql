-- Daily question and snapshot: shared prompt, server-stamped writes, blind reveal, ping limits.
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
create function tests.v(name text) returns text language sql stable as $$
  select v from tests.vars where k = name
$$;
create function tests.login(name text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', tests.id(name), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on all functions in schema tests to authenticated;

-- A paired space, plus an outsider.
select tests.new_user('fish');
select tests.new_user('turtle');
select tests.new_user('crab');
with s as (insert into public.spaces (home_timezone) values ('Pacific/Auckland') returning id)
insert into tests.vars select 'space', id::text from s;
insert into public.space_members (space_id, user_id) values
  (tests.id('space'), tests.id('fish')),
  (tests.id('space'), tests.id('turtle'));
insert into tests.vars values ('today', private.space_today(tests.id('space'))::text);

-- Both partners get the same prompt.
select tests.login('fish');
insert into tests.vars select 'prompt', (public.get_or_create_today() -> 'prompt' ->> 'id');
select ok(tests.v('prompt') is not null, 'today has a prompt');
select is(
  public.get_or_create_today() ->> 'day', tests.v('today'),
  'day follows the space home timezone'
);
select tests.login('turtle');
select is(
  public.get_or_create_today() -> 'prompt' ->> 'id', tests.v('prompt'), 'partners share the prompt'
);
select is((select count(*) from public.daily_prompts)::int, 1, 'one prompt row per day');

-- Fish answers with spoofed owner/space (and the "today" placeholder day); the server stamps the real values.
select tests.login('fish');
insert into public.prompt_answers (space_id, day, created_by, body)
values (gen_random_uuid(), '1970-01-01', tests.id('turtle'), 'fish answer');
select results_eq(
  $$ select created_by, space_id, day::text from public.prompt_answers $$,
  $$ values (tests.id('fish'), tests.id('space'), tests.v('today')) $$,
  'answer is stamped with caller, space and today'
);
select throws_ok(
  $$ insert into public.prompt_answers (body) values ('again') $$, '23505', null,
  'one answer per person per day'
);
select throws_ok(
  $$ insert into public.prompt_answers (body) values (repeat('x', 1001)) $$, '23514', null,
  'answers are capped at 1000 characters'
);

-- Blind reveal: turtle can't see fish's answer before answering.
select tests.login('turtle');
select is((select count(*) from public.prompt_answers)::int, 0, 'partner answer hidden before answering');
select ok(public.get_or_create_today() -> 'partner_answer' = 'null'::jsonb, 'RPC hides partner answer');
select ok((public.get_or_create_today() ->> 'partner_answered')::boolean, 'RPC says partner answered');
select throws_ok(
  $$ update public.prompt_answers set body = 'edited' $$, '42501', null, 'answers cannot be edited'
);

insert into public.prompt_answers (body) values ('turtle answer');
select is((select count(*) from public.prompt_answers)::int, 2, 'both answers visible after answering');
select is(
  public.get_or_create_today() -> 'partner_answer' ->> 'body', 'fish answer',
  'RPC reveals partner answer after answering'
);

select tests.login('fish');
select is((select count(*) from public.prompt_answers)::int, 2, 'first answerer now sees both');

-- Outsider sees nothing.
select tests.login('crab');
select is((select count(*) from public.prompt_answers)::int, 0, 'outsider sees no answers');
select is((select count(*) from public.daily_prompts)::int, 0, 'outsider sees no prompts');
select throws_ok(
  $$ insert into public.prompt_answers (body) values ('sneaky') $$, '42501', null,
  'outsider cannot answer (no space)'
);
select throws_ok(
  $$ select public.get_or_create_today() $$, 'P0001', 'no_space', 'outsider has no today'
);

-- Snapshots: paths must match the layout; reveal mirrors answers.
select tests.login('fish');
select throws_ok(
  $$ insert into public.snapshots (storage_path, thumb_path, width, height)
     values ('x/y/z.jpg', 'x/y/z_thumb.jpg', 10, 10) $$,
  '22023', 'invalid_storage_path', 'snapshot paths are validated'
);
insert into public.snapshots (storage_path, thumb_path, width, height)
select p || '.jpg', p || '_thumb.jpg', 2048, 1536
from (select tests.v('space') || '/' || tests.v('today') || '/' || tests.v('fish') as p) s;
select is((select count(*) from public.snapshots)::int, 1, 'own snapshot visible');

select tests.login('turtle');
select is((select count(*) from public.snapshots)::int, 0, 'partner snapshot hidden before snapping');
insert into public.snapshots (storage_path, thumb_path, width, height)
select p || '.jpg', p || '_thumb.jpg', 1536, 2048
from (select tests.v('space') || '/' || tests.v('today') || '/' || tests.v('turtle') as p) s;
select is((select count(*) from public.snapshots)::int, 2, 'both snapshots visible after snapping');

-- Pings: 30 per 10 minutes.
select tests.login('fish');
select lives_ok(
  $$ insert into public.pings (kind) select 'heart' from generate_series(1, 30) $$, '30 pings allowed'
);
select throws_ok(
  $$ insert into public.pings (kind) values ('heart') $$, 'P0001', 'rate_limited',
  'the 31st ping in 10 minutes is refused'
);
select tests.login('turtle');
select is((select count(*) from public.pings)::int, 30, 'partner sees the pings');

reset role;
select * from finish();
rollback;
