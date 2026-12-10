-- Realtime change signals. Realtime applies RLS per subscriber, so a partner's answer or
-- snapshot event is only delivered once the reveal rule passes. Clients treat events as
-- "something changed, refetch", never as data.

alter publication supabase_realtime add table
  public.spaces,
  public.space_members,
  public.profiles,
  public.daily_prompts,
  public.prompt_answers,
  public.snapshots,
  public.pings,
  public.events,
  public.scrapbook_entries,
  public.scrapbook_photos,
  public.bucket_items;
