-- Typo-tolerant piece search for /search ("chrt" finds "Chart basics").
-- actions/search.ts calls this only when full-text and title matches come up
-- short, and ignores an error, so the app works before this is applied.
create extension if not exists pg_trgm with schema extensions;

create index if not exists content_objects_title_trgm
  on public.content_objects using gin (lower(title) extensions.gin_trgm_ops)
  where status = 'published' and visibility = 'public';

create or replace function public.search_pieces_fuzzy(q text, lim int default 30)
returns setof uuid
language sql
stable
security invoker
set search_path = public, extensions
as $$
  select c.id
  from public.content_objects c
  where c.status = 'published'
    and c.visibility = 'public'
    and (
      extensions.word_similarity(lower(q), lower(c.title)) > 0.3
      or exists (select 1 from unnest(coalesce(c.tags, '{}')) t where extensions.similarity(lower(q), lower(t)) > 0.4)
    )
  order by extensions.word_similarity(lower(q), lower(c.title)) desc, c.published_at desc
  limit least(greatest(lim, 1), 50)
$$;

revoke all on function public.search_pieces_fuzzy(text, int) from public, anon, authenticated;
grant execute on function public.search_pieces_fuzzy(text, int) to service_role;
