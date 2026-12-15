-- Stale offline answers, the shared "today changed" signal, handing a phone's push endpoint to
-- the next person, and the hourly photo cleanup request.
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
grant execute on all functions in schema tests to authenticated;

select tests.new_user('fish');
select tests.new_user('turtle');
with s as (insert into public.spaces (home_timezone) values ('America/Los_Angeles') returning id)
insert into tests.vars select 'space', id::text from s;
insert into public.space_members (space_id, user_id) values
  (tests.id('space'), tests.id('fish')),
  (tests.id('space'), tests.id('turtle'));

-- An answer queued for a day that has ended is refused, not filed under today's question.
select tests.login('fish');
select public.get_or_create_today();
select throws_ok(
  $$ insert into public.prompt_answers (space_id, body, day)
     values (tests.id('space'), 'late', date '2000-01-01') $$,
  '22023', 'stale_day', 'an answer for an ended day is refused'
);
select lives_ok(
  $$ insert into public.prompt_answers (space_id, body, day)
     values (tests.id('space'), 'now', private.space_today(tests.id('space'))) $$,
  'an answer naming today is accepted'
);

-- Answering bumps the shared row both members can see (the realtime signal).
reset role;
select ok(
  (select activity_at from public.daily_prompts where space_id = tests.id('space')) is not null,
  'answering marks today as changed'
);

-- A phone's endpoint moves to whoever turns notifications on there next.
select tests.login('fish');
select public.save_push_subscription('https://push.example/abc', 'k1', 'a1', 'phone');
select tests.login('turtle');
select lives_ok(
  $$ select public.save_push_subscription('https://push.example/abc', 'k2', 'a2', 'phone') $$,
  'the next person can take over the endpoint'
);
reset role;
select is(
  (select user_id from public.push_subscriptions where endpoint = 'https://push.example/abc'),
  tests.id('turtle'),
  'the endpoint now belongs to the new person'
);
select is(
  (select count(*) from public.push_subscriptions)::int, 1, 'still one row per endpoint'
);
set local role anon;
select throws_ok(
  $$ select public.save_push_subscription('https://push.example/x', 'k', 'a') $$,
  '42501', null, 'signed-out callers cannot save subscriptions'
);
reset role;

-- Cleanup asks the notify function only when files are queued.
insert into private.settings values
  ('notify_url', 'http://localhost/notify'), ('notify_secret', 's');
delete from net.http_request_queue;
select private.request_storage_cleanup();
select is((select count(*) from net.http_request_queue)::int, 0, 'nothing queued, nothing sent');
insert into private.storage_deletions (bucket_id, name) values ('snapshots', 'x/y.jpg');
select private.request_storage_cleanup();
select is(
  (select convert_from(body, 'utf8')::jsonb ->> 'kind' from net.http_request_queue),
  'cleanup',
  'queued files trigger a cleanup request'
);

select * from finish();
rollback;
