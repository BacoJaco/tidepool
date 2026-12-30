-- Birthdays: visible to both people, set only by their owner or by hand.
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

insert into public.profiles (user_id, display_name, timezone)
values (tests.id('fish'), 'Fish', 'UTC'), (tests.id('turtle'), 'Turtle', 'UTC'),
       (tests.id('crab'), 'Crab', 'UTC');
select lives_ok($$ update public.profiles set birthday = '02-29' where user_id = tests.id('fish') $$,
  'a month and day is accepted');
select throws_ok($$ update public.profiles set birthday = '13-01' where user_id = tests.id('fish') $$,
  '23514', null, 'an impossible month is refused');
select tests.login('turtle');
select is((select birthday from public.profiles where user_id = tests.id('fish')), '02-29',
  'your partner sees it');
update public.profiles set birthday = '01-01' where user_id = tests.id('fish');
select is((select birthday from public.profiles where user_id = tests.id('fish')), '02-29',
  'your partner cannot change it');
select tests.login('crab');
select is((select count(*)::int from public.profiles where birthday is not null), 0,
  'nobody else sees it');

select * from finish();
rollback;
