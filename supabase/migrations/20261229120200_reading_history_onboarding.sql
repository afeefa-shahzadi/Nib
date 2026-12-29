-- Onboarding: a new account sees /welcome once. Existing accounts are marked done.
alter table public.profiles add column if not exists onboarded_at timestamptz;
update public.profiles set onboarded_at = now() where onboarded_at is null;

-- Reading history: one row per (reader, piece), bumped on every open.
create table if not exists public.reading_history (
  user_id uuid not null references public.profiles(id) on delete cascade,
  content_object_id uuid not null references public.content_objects(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (user_id, content_object_id)
);
create index if not exists reading_history_user_recent_idx
  on public.reading_history (user_id, last_read_at desc);

alter table public.reading_history enable row level security;
create policy "reading_history_owner_select" on public.reading_history
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "reading_history_owner_delete" on public.reading_history
  for delete to authenticated using ((select auth.uid()) = user_id);
-- Writes go through the service role in actions/reading-history.ts, pinned to the caller.
