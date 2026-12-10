-- Storage policies: snapshot uploads are pinned to your own file for today, and your
-- partner's snapshot can't be read until you've sent yours. Scrapbook is members-only.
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

select tests.new_user('fish');
select tests.new_user('turtle');
select tests.new_user('crab');
with s as (insert into public.spaces (home_timezone) values ('America/Los_Angeles') returning id)
insert into tests.vars select 'space', id::text from s;
insert into public.space_members (space_id, user_id) values
  (tests.id('space'), tests.id('fish')),
  (tests.id('space'), tests.id('turtle'));
insert into tests.vars values
  ('today', private.space_today(tests.id('space'))::text),
  ('yesterday', (private.space_today(tests.id('space')) - 1)::text),
  ('snap_dir', tests.v('space') || '/' || private.space_today(tests.id('space'))::text);

-- Uploading.
select tests.login('fish');
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('snapshots', %L), ('snapshots', %L) $$,
    tests.v('snap_dir') || '/' || tests.v('fish') || '.jpg',
    tests.v('snap_dir') || '/' || tests.v('fish') || '_thumb.jpg'),
  'can upload own snapshot for today'
);
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('snapshots', %L) $$,
    tests.v('snap_dir') || '/' || tests.v('turtle') || '.jpg'),
  '42501', null, 'cannot upload as partner'
);
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('snapshots', %L) $$,
    tests.v('space') || '/' || tests.v('yesterday') || '/' || tests.v('fish') || '.jpg'),
  '42501', null, 'cannot backdate a snapshot upload'
);
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('snapshots', %L) $$,
    gen_random_uuid()::text || '/' || tests.v('today') || '/' || tests.v('fish') || '.jpg'),
  '42501', null, 'cannot upload into another space'
);
-- Fish records the snapshot row (as the app does after uploading).
insert into public.snapshots (storage_path, thumb_path, width, height)
values (tests.v('snap_dir') || '/' || tests.v('fish') || '.jpg',
        tests.v('snap_dir') || '/' || tests.v('fish') || '_thumb.jpg', 100, 100);
select is(
  (select count(*) from storage.objects where bucket_id = 'snapshots')::int, 2,
  'uploader can read own snapshot files'
);

-- Reveal.
select tests.login('turtle');
select is(
  (select count(*) from storage.objects where bucket_id = 'snapshots')::int, 0,
  'partner snapshot files hidden before snapping'
);
insert into storage.objects (bucket_id, name)
values ('snapshots', tests.v('snap_dir') || '/' || tests.v('turtle') || '.jpg'),
       ('snapshots', tests.v('snap_dir') || '/' || tests.v('turtle') || '_thumb.jpg');
select is(
  (select count(*) from storage.objects where bucket_id = 'snapshots')::int, 2,
  'uploading files alone does not reveal (the snapshot row is what counts)'
);
insert into public.snapshots (storage_path, thumb_path, width, height)
values (tests.v('snap_dir') || '/' || tests.v('turtle') || '.jpg',
        tests.v('snap_dir') || '/' || tests.v('turtle') || '_thumb.jpg', 100, 100);
select is(
  (select count(*) from storage.objects where bucket_id = 'snapshots')::int, 4,
  'partner snapshot files visible after snapping'
);

select tests.login('crab');
select is(
  (select count(*) from storage.objects where bucket_id = 'snapshots')::int, 0,
  'outsider sees no snapshot files'
);

-- Scrapbook.
select tests.login('fish');
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('scrapbook', %L) $$,
    tests.v('space') || '/' || gen_random_uuid() || '/' || gen_random_uuid() || '.jpg'),
  'member can upload scrapbook photos'
);
select tests.login('turtle');
select is(
  (select count(*) from storage.objects where bucket_id = 'scrapbook')::int, 1,
  'partner can read scrapbook photos'
);
select tests.login('crab');
select is(
  (select count(*) from storage.objects where bucket_id = 'scrapbook')::int, 0,
  'outsider cannot read scrapbook photos'
);
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('scrapbook', %L) $$,
    tests.v('space') || '/' || gen_random_uuid() || '/' || gen_random_uuid() || '.jpg'),
  '42501', null, 'outsider cannot upload into the space'
);

reset role;
select * from finish();
rollback;
