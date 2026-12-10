-- Deleting an account removes the person's rows, queues their files and dissolves the space.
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
with s as (insert into public.spaces (home_timezone) values ('UTC') returning id)
insert into tests.vars select 'space', id::text from s;
insert into public.space_members (space_id, user_id) values
  (tests.id('space'), tests.id('fish')),
  (tests.id('space'), tests.id('turtle'));

select tests.login('fish');
insert into public.profiles (user_id, display_name, timezone) values (tests.id('fish'), 'Fish', 'UTC');
insert into public.prompt_answers (body) values ('fish answer');
insert into public.scrapbook_entries (happened_on, title) values (current_date, 'Fish memory');
insert into public.scrapbook_photos (id, entry_id, storage_path, thumb_path, width, height)
select g, e.id, e.space_id || '/' || e.id || '/' || g || '.jpg',
       e.space_id || '/' || e.id || '/' || g || '_thumb.jpg', 10, 10
from public.scrapbook_entries e, (select gen_random_uuid() as g) s;

select throws_ok(
  $$ select * from public.take_storage_deletions() $$, '42501', null,
  'signed-in users cannot drain the storage queue'
);

reset role;
delete from auth.users where id = tests.id('fish');

select is((select count(*) from public.profiles where user_id = tests.id('fish'))::int, 0, 'profile deleted');
select is((select count(*) from public.prompt_answers where created_by = tests.id('fish'))::int, 0, 'answers deleted');
select is((select count(*) from public.scrapbook_entries where created_by = tests.id('fish'))::int, 0, 'scrapbook entries deleted');
select is(
  (select status from public.spaces where id = tests.id('space')), 'dissolved',
  'space is dissolved when a member account is deleted'
);
select is(
  (select count(*) from private.storage_deletions where bucket_id = 'scrapbook')::int, 2,
  'photo files are queued for removal'
);

set local role service_role;
select is((select count(*) from public.take_storage_deletions())::int, 2, 'service role claims the queue');
reset role;
select is((select count(*) from private.storage_deletions)::int, 0, 'claimed items leave the queue');

select * from finish();
rollback;
