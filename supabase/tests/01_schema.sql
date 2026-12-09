-- Schema-wide guarantees: RLS everywhere, nothing for anon, reference data present.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

select is_empty(
  $$
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
  $$,
  'every public table has RLS enabled'
);

select is_empty(
  $$
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
      and (has_table_privilege('anon', c.oid, 'select')
        or has_table_privilege('anon', c.oid, 'insert')
        or has_table_privilege('anon', c.oid, 'update')
        or has_table_privilege('anon', c.oid, 'delete'))
  $$,
  'anon has no privileges on public tables'
);

select is_empty(
  $$
    select p.oid::regprocedure::text
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private')
      and has_function_privilege('anon', p.oid, 'execute')
  $$,
  'anon cannot execute any public or private function'
);

select ok(
  not has_table_privilege('authenticated', 'private.rate_limits', 'select'),
  'clients cannot read private tables'
);

select ok(
  not has_table_privilege('authenticated', 'public.prompt_answers', 'update'),
  'answers are immutable'
);

select ok(
  not has_table_privilege('authenticated', 'public.spaces', 'insert'),
  'spaces are only created through RPCs'
);

select cmp_ok(
  (select count(*) from public.prompts where active)::int, '>=', 150, 'at least 150 prompts'
);

select is(
  (select count(distinct category) from public.prompts)::int, 6, 'prompts cover six categories'
);

select set_eq(
  'select id from public.avatars', array['fish', 'turtle'], 'fish and turtle avatars exist'
);

select results_eq(
  $$
    select id, public, file_size_limit, allowed_mime_types
    from storage.buckets
    where id in ('snapshots', 'scrapbook')
    order by id
  $$,
  $$
    values
      ('scrapbook'::text, false, 10485760::bigint, array['image/jpeg']::text[]),
      ('snapshots'::text, false, 10485760::bigint, array['image/jpeg']::text[])
  $$,
  'photo buckets are private, JPEG-only, 10 MB'
);

select * from finish();
rollback;
