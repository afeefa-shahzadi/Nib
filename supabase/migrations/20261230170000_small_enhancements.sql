-- Editable piece addresses, reorderable collections, and reports about people and debate messages.
-- Apply this BEFORE deploying the code that uses it.

-- ---------- piece addresses ----------
-- True once the author picks an address, so the first publish doesn't rename it from the title.
ALTER TABLE public.content_objects ADD COLUMN IF NOT EXISTS slug_custom boolean NOT NULL DEFAULT false;

-- Addresses a live piece used to have. Links to them keep working.
CREATE TABLE IF NOT EXISTS public.piece_old_slugs (
  slug text PRIMARY KEY,
  piece_id uuid NOT NULL REFERENCES public.content_objects(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS piece_old_slugs_piece_idx ON public.piece_old_slugs (piece_id);
ALTER TABLE public.piece_old_slugs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.piece_old_slugs FROM anon, authenticated;
GRANT ALL ON public.piece_old_slugs TO service_role;

-- Pieces are looked up by address alone, so two must never share one, nor take one that still redirects.
CREATE OR REPLACE FUNCTION public.set_piece_slug(p_user uuid, p_piece uuid, p_slug text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE piece public.content_objects;
BEGIN
  IF p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR length(p_slug) NOT BETWEEN 3 AND 80 THEN RAISE EXCEPTION 'bad_slug'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('piece_slug:' || p_slug));
  SELECT * INTO piece FROM public.content_objects WHERE id = p_piece AND author_id = p_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
  IF piece.moderation_hold IS NOT NULL THEN RAISE EXCEPTION 'held'; END IF;
  IF piece.slug = p_slug THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.content_objects WHERE slug = p_slug AND id <> p_piece)
    OR EXISTS (SELECT 1 FROM public.piece_old_slugs WHERE slug = p_slug AND piece_id <> p_piece)
  THEN RAISE EXCEPTION 'taken'; END IF;
  DELETE FROM public.piece_old_slugs WHERE slug = p_slug; -- taking one of its own old addresses back
  IF piece.published_at IS NOT NULL THEN
    INSERT INTO public.piece_old_slugs (slug, piece_id) VALUES (piece.slug, p_piece) ON CONFLICT (slug) DO NOTHING;
  END IF;
  UPDATE public.content_objects SET slug = p_slug, slug_custom = true WHERE id = p_piece;
END $$;
REVOKE ALL ON FUNCTION public.set_piece_slug(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_piece_slug(uuid, uuid, text) TO service_role;

-- ---------- collection order ----------
-- Empty position = added since the last reorder: those come last, oldest first.
ALTER TABLE public.collection_items ADD COLUMN IF NOT EXISTS position integer;
CREATE OR REPLACE FUNCTION public.reorder_collection(p_user uuid, p_collection uuid, p_pieces uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.collections WHERE id = p_collection AND curator_id = p_user)
  THEN RAISE EXCEPTION 'not_found'; END IF;
  UPDATE public.collection_items i SET position = array_position(p_pieces, i.content_object_id)
  WHERE i.collection_id = p_collection;
END $$;
REVOKE ALL ON FUNCTION public.reorder_collection(uuid, uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reorder_collection(uuid, uuid, uuid[]) TO service_role;

-- ---------- reports ----------
ALTER TABLE public.content_reports ALTER COLUMN content_object_id DROP NOT NULL; -- a profile isn't on a piece
ALTER TABLE public.content_reports DROP CONSTRAINT IF EXISTS content_reports_target_type_check;
ALTER TABLE public.content_reports ADD CONSTRAINT content_reports_target_type_check
  CHECK (target_type IN ('piece', 'comment', 'profile', 'debate_message'));
