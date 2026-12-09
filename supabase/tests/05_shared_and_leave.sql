-- Shared tables (events, scrapbook, bucket list) and leaving a space.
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

-- fish+turtle are paired; crab is in a separate space of its own.
select tests.new_user('fish');
select tests.new_user('turtle');
select tests.new_user('crab');
select tests.new_user('dove');
select tests.new_user('eel');
insert into public.spaces (id, home_timezone) values (gen_random_uuid(), 'UTC');
insert into tests.vars select 'space', id::text from public.spaces;
insert into public.space_members (space_id, user_id) values
  (tests.id('space'), tests.id('fish')),
  (tests.id('space'), tests.id('turtle'));

select tests.login('crab');
select public.create_space('UTC');
insert into public.scrapbook_entries (happened_on, title) values (current_date, 'crab memory');
insert into tests.vars select 'crab_entry', id::text from public.scrapbook_entries;

-- Events: stamped on insert, ownership can't be changed later.
select tests.login('fish');
insert into public.events (title, starts_at, kind, created_by, space_id)
values ('Next visit', now() + interval '12 days', 'visit', tests.id('turtle'), tests.id('crab'));
select results_eq(
  $$ select created_by, space_id from public.events $$,
  $$ values (tests.id('fish'), tests.id('space')) $$,
  'event is stamped with caller and space'
);

select tests.login('turtle');
update public.events set title = 'Visit!', created_by = tests.id('turtle'), space_id = tests.id('crab');
select results_eq(
  $$ select title, created_by, space_id from public.events $$,
  $$ values ('Visit!'::text, tests.id('fish'), tests.id('space')) $$,
  'partner can edit an event but not its owner or space'
);

select tests.login('crab');
select is((select count(*) from public.events)::int, 0, 'outsider sees no events');
select is(
  (with u as (update public.events set title = 'x' returning 1) select count(*) from u)::int, 0,
  'outsider cannot edit events'
);

-- Bucket list: done_by/done_at follow the done flag; links stay inside the space.
select tests.login('fish');
insert into public.bucket_items (title, category) values ('Build a lighthouse', 'minecraft');
select tests.login('turtle');
update public.bucket_items set done = true;
select results_eq(
  $$ select done_by, done_at is not null from public.bucket_items $$,
  $$ values (tests.id('turtle'), true) $$,
  'completing an item records who and when'
);
update public.bucket_items set done = false;
select ok(
  (select done_by is null and done_at is null from public.bucket_items),
  'un-completing clears who and when'
);
select throws_ok(
  format($$ update public.bucket_items set scrapbook_entry_id = %L $$, tests.v('crab_entry')),
  '22023', 'entry_not_in_space', 'cannot link another space''s scrapbook entry'
);

-- Scrapbook: tag rules, photo paths, 20-photo cap.
select tests.login('fish');
select throws_ok(
  $$ insert into public.scrapbook_entries (happened_on, tags) values (current_date, '{BadTag}') $$,
  '23514', null, 'tags must be lowercase'
);
select throws_ok(
  $$ insert into public.scrapbook_entries (happened_on, tags)
     values (current_date, '{a,b,c,d,e,f,g,h,i}') $$,
  '23514', null, 'at most 8 tags'
);
insert into public.scrapbook_entries (happened_on, title, tags)
values (current_date, 'Movie night', '{date-night,funny}');
insert into tests.vars select 'entry', id::text from public.scrapbook_entries;
select throws_ok(
  format($$ insert into public.scrapbook_photos (entry_id, storage_path, thumb_path, width, height)
            values (%L, 'a.jpg', 'a_thumb.jpg', 1, 1) $$, tests.v('entry')),
  '22023', 'invalid_storage_path', 'photo paths are validated'
);
select lives_ok(
  format($$ insert into public.scrapbook_photos (id, entry_id, storage_path, thumb_path, width, height)
            select g, %L, %L || '/' || g || '.jpg', %L || '/' || g || '_thumb.jpg', 10, 10
            from (select gen_random_uuid() as g from generate_series(1, 20)) s $$,
    tests.v('entry'), tests.v('space') || '/' || tests.v('entry'),
    tests.v('space') || '/' || tests.v('entry')),
  'up to 20 photos per entry'
);
select throws_ok(
  format($$ insert into public.scrapbook_photos (id, entry_id, storage_path, thumb_path, width, height)
            select g, %L, %L || '/' || g || '.jpg', %L || '/' || g || '_thumb.jpg', 10, 10
            from (select gen_random_uuid() as g) s $$,
    tests.v('entry'), tests.v('space') || '/' || tests.v('entry'),
    tests.v('space') || '/' || tests.v('entry')),
  '22023', 'too_many_photos', 'the 21st photo is refused'
);
select throws_ok(
  format($$ insert into public.scrapbook_photos (id, entry_id, storage_path, thumb_path, width, height)
            select g, %L, %L || '/' || g || '.jpg', %L || '/' || g || '_thumb.jpg', 10, 10
            from (select gen_random_uuid() as g) s $$,
    tests.v('crab_entry'), tests.v('space') || '/' || tests.v('crab_entry'),
    tests.v('space') || '/' || tests.v('crab_entry')),
  '22023', 'entry_not_in_space', 'cannot attach photos to another space''s entry'
);

-- Turtle adds content, then leaves without keeping it.
select tests.login('turtle');
insert into public.prompt_answers (body) values ('turtle answer');
insert into public.events (title, starts_at) values ('Turtle call', now() + interval '1 day');
insert into public.scrapbook_entries (happened_on, title) values (current_date, 'Turtle memory');
insert into public.scrapbook_photos (id, entry_id, storage_path, thumb_path, width, height)
select g, e.id, e.space_id || '/' || e.id || '/' || g || '.jpg',
       e.space_id || '/' || e.id || '/' || g || '_thumb.jpg', 10, 10
from public.scrapbook_entries e, (select gen_random_uuid() as g) s
where e.title = 'Turtle memory';
select lives_ok($$ select public.leave_space() $$, 'leaving is one call');

select is((select count(*) from public.spaces)::int, 0, 'leaver loses access immediately');
select is((select count(*) from public.events)::int, 0, 'leaver sees no events');

select tests.login('fish');
select is((select status from public.spaces), 'dissolved', 'space is dissolved');
select is((select count(*) from public.space_members)::int, 1, 'only the remaining partner is a member');
select is(
  (select count(*) from public.events where title = 'Turtle call')::int, 0,
  'leaver''s content is removed by default'
);
select is(
  (select count(*) from public.scrapbook_entries where title = 'Movie night')::int, 1,
  'remaining partner keeps their own content (read-only)'
);
select throws_ok(
  $$ insert into public.events (title, starts_at) values ('After', now()) $$, '42501', null,
  'dissolved space is read-only'
);

reset role;
select is(
  (select count(*) from private.storage_deletions where bucket_id = 'scrapbook')::int, 2,
  'leaver''s photo files are queued for deletion'
);

select tests.login('turtle');
select lives_ok($$ select public.create_space('UTC') $$, 'leaver can start a new space');

-- Leaving while keeping shared memories.
reset role;
insert into public.spaces (id, home_timezone) values (gen_random_uuid(), 'UTC');
insert into tests.vars
select 'space2', id::text from public.spaces
where id not in (select space_id from public.space_members);
insert into public.space_members (space_id, user_id) values
  (tests.id('space2'), tests.id('dove')),
  (tests.id('space2'), tests.id('eel'));
select tests.login('eel');
insert into public.events (title, starts_at) values ('Eel event', now());
select public.leave_space(keep_shared => true);
select tests.login('dove');
select is(
  (select count(*) from public.events where title = 'Eel event')::int, 1,
  'keep_shared leaves the leaver''s content visible to the partner'
);

reset role;
select * from finish();
rollback;
