-- LOCAL DEVELOPMENT ONLY. Loaded by `supabase db reset` on the local stack; never pushed to a
-- hosted project. Two confirmed users, already paired:
--   fish@test.local   / tidepool-local-dev
--   turtle@test.local / tidepool-local-dev

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'fish@test.local',
   extensions.crypt('tidepool-local-dev', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
  ('22222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'turtle@test.local',
   extensions.crypt('tidepool-local-dev', extensions.gen_salt('bf')), now(),
   '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');

insert into auth.identities (
  id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at
)
select gen_random_uuid(), u.id, u.id::text, 'email',
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       now(), now(), now()
from auth.users u
where u.email in ('fish@test.local', 'turtle@test.local');

insert into public.spaces (id, home_timezone)
values ('33333333-3333-4333-8333-333333333333', 'America/Los_Angeles');

insert into public.space_members (space_id, user_id) values
  ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111'),
  ('33333333-3333-4333-8333-333333333333', '22222222-2222-4222-8222-222222222222');

insert into public.profiles (user_id, display_name, avatar_id, timezone, city_label, lat, lon)
values
  ('11111111-1111-4111-8111-111111111111', 'Fish', 'fish', 'America/Los_Angeles',
   'Portland, OR', 45.52, -122.68),
  ('22222222-2222-4222-8222-222222222222', 'Turtle', 'turtle', 'America/New_York',
   'Boston, MA', 42.36, -71.06);
