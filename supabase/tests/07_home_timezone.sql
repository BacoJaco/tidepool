-- Changing the shared day's timezone.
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

select tests.login('turtle');
select lives_ok($$ select public.set_home_timezone('Europe/London') $$, 'a member can change it');
select is((select home_timezone from public.spaces), 'Europe/London', 'both members see the change');
select throws_ok($$ select public.set_home_timezone('Mars/Olympus') $$, '22023', 'invalid_timezone',
  'unknown timezones are refused');

select tests.login('crab');
select throws_ok($$ select public.set_home_timezone('UTC') $$, 'P0001', 'no_space',
  'someone outside a space cannot change anything');

reset role;
select is((select home_timezone from public.spaces where id = (select v::uuid from tests.vars where k = 'space')),
  'Europe/London', 'the outsider changed nothing');

update public.spaces set status = 'dissolved';
select tests.login('fish');
select throws_ok($$ select public.set_home_timezone('UTC') $$, 'P0001', 'no_space',
  'a dissolved space cannot be changed');

reset role;
select * from finish();
rollback;
