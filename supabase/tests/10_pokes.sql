-- Hits and kisses: who may send, read and mark them, and what happens to old ones.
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
select tests.new_user('crab');
with s as (insert into public.spaces (home_timezone) values ('America/Los_Angeles') returning id)
insert into tests.vars select 'space', id::text from s;
insert into public.space_members (space_id, user_id)
values ((select v::uuid from tests.vars where k = 'space'), tests.id('fish')),
       ((select v::uuid from tests.vars where k = 'space'), tests.id('turtle'));


select tests.login('fish');
insert into public.pokes (kind, seen_at, created_by) values ('hit', now(), tests.id('turtle'));
insert into public.pokes (kind) values ('kiss');
select is(
  (select count(*) from public.pokes where created_by = tests.id('fish') and seen_at is null)::int,
  2, 'the sender is stamped and new ones are unseen'
);
select throws_ok($$ insert into public.pokes (kind) values ('slap') $$, '23514', null,
  'only hits and kisses');
update public.pokes set seen_at = now();
select is((select count(*) from public.pokes where seen_at is null)::int, 2,
  'the sender cannot mark their own as seen');
select throws_ok($$ update public.pokes set kind = 'hit' $$, '42501', null, 'the kind is fixed');
select throws_ok($$ delete from public.pokes $$, '42501', null, 'clients cannot delete them');

select tests.login('crab');
select is((select count(*) from public.pokes)::int, 0, 'an outsider sees none');
update public.pokes set seen_at = now();

select tests.login('turtle');
select is((select count(*) from public.pokes where seen_at is null)::int, 2,
  'the partner sees them waiting');
update public.pokes set seen_at = '2000-01-01' where kind = 'hit';
select ok((select seen_at > now() - interval '1 minute' from public.pokes where kind = 'hit'),
  'the server sets the time it was seen');

-- Sixty in ten minutes, then a rest.
select lives_ok($$ insert into public.pokes (kind) select 'hit' from generate_series(1, 60) $$,
  '60 allowed');
select throws_ok($$ insert into public.pokes (kind) values ('hit') $$, 'P0001', 'rate_limited',
  'the 61st is refused');

reset role;
select is_empty(
  $$ select tgname from pg_trigger where tgrelid = 'public.pokes'::regclass and tgname = 'z_notify' $$,
  'no phone notification is sent');

-- Clean-up keeps what is still waiting.
update public.pokes set created_at = now() - interval '29 days' where kind = 'kiss';
alter table public.pokes disable trigger b_rules;
update public.pokes set seen_at = now() - interval '2 days' where created_by = tests.id('turtle');
alter table public.pokes enable trigger b_rules;
select private.clean_pokes();
select results_eq($$ select kind from public.pokes order by kind $$,
  $$ values ('hit'::text), ('kiss'::text) $$, 'played ones go after a day, waiting ones stay');
update public.pokes set created_at = now() - interval '31 days' where kind = 'kiss';
select private.clean_pokes();
select is((select count(*) from public.pokes where kind = 'kiss')::int, 0,
  'unplayed ones go after 30 days');

-- Leaving removes the leaver's.
select tests.login('fish');
select public.leave_space(true);
reset role;
select is((select count(*) from public.pokes where created_by = tests.id('fish'))::int, 0,
  'leaving removes the leaver''s');

select * from finish();
rollback;
