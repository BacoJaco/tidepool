-- A birthday, as MM-DD without the year. On that day, in the person's own timezone, their
-- character wears a party hat for both people. There's no setting for it yet: it's set by hand.
alter table public.profiles add column birthday text
  check (birthday ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$');
