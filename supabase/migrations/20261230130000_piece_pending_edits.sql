-- Edits to a published piece wait here until the author presses Update, so
-- readers never see a half-finished sentence.
--
-- Apply this BEFORE deploying the code that uses it: with the code live and no
-- table, edits to published pieces fail to save.

CREATE TABLE IF NOT EXISTS public.piece_pending_edits (
  piece_id uuid PRIMARY KEY REFERENCES public.content_objects(id) ON DELETE CASCADE,
  blocks jsonb CHECK (blocks IS NULL OR jsonb_typeof(blocks) = 'array'),
  meta jsonb CHECK (meta IS NULL OR jsonb_typeof(meta) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The author may read their own; every write goes through a server action.
ALTER TABLE public.piece_pending_edits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.piece_pending_edits FROM anon, authenticated;
GRANT SELECT ON public.piece_pending_edits TO authenticated;
GRANT ALL ON public.piece_pending_edits TO service_role;

DROP POLICY IF EXISTS "Authors read their own pending edits" ON public.piece_pending_edits;
CREATE POLICY "Authors read their own pending edits" ON public.piece_pending_edits
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.content_objects c
    WHERE c.id = piece_id AND c.author_id = (SELECT auth.uid())));
DROP POLICY IF EXISTS mfa_required ON public.piece_pending_edits;
CREATE POLICY mfa_required ON public.piece_pending_edits AS RESTRICTIVE TO authenticated
  USING ((SELECT private.mfa_ok())) WITH CHECK ((SELECT private.mfa_ok()));

-- Same reason as blocks_drop_stale_piece_crdt: the composer prefers its synced
-- snapshot, so a write (or a discard) here has to drop the old one.
CREATE OR REPLACE FUNCTION private.drop_crdt_on_pending_edit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.piece_crdt WHERE piece_id = coalesce(NEW.piece_id, OLD.piece_id);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS pending_edits_drop_stale_piece_crdt ON public.piece_pending_edits;
CREATE TRIGGER pending_edits_drop_stale_piece_crdt
AFTER INSERT OR UPDATE OF blocks OR DELETE ON public.piece_pending_edits
FOR EACH ROW EXECUTE FUNCTION private.drop_crdt_on_pending_edit();

-- Makes the waiting edits live in one transaction: readers get the old piece or
-- the new one, never a mix, and the previous text is kept in History. Blocks
-- keep their ids, so comments and poll votes stay attached.
CREATE OR REPLACE FUNCTION public.apply_piece_update(p_piece_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE e public.piece_pending_edits;
BEGIN
  SELECT * INTO e FROM public.piece_pending_edits WHERE piece_id = p_piece_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  IF e.blocks IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(e.blocks) x
      JOIN public.blocks b ON b.id = (x->>'id')::uuid
      WHERE b.content_object_id <> p_piece_id
    ) THEN
      RAISE EXCEPTION 'block belongs to another piece' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.piece_versions (piece_id, author_id, message, is_auto, blocks_snapshot)
    SELECT c.id, c.author_id, 'Before update', true, jsonb_agg(jsonb_build_object(
      'id', b.id, 'type', b.type, 'content', b.content, 'semantic_role', b.semantic_role,
      'mode_visibility', b.mode_visibility, 'monetization_eligible', b.monetization_eligible,
      'is_nsfw', b.is_nsfw) ORDER BY b."order")
    FROM public.content_objects c JOIN public.blocks b ON b.content_object_id = c.id
    WHERE c.id = p_piece_id GROUP BY c.id, c.author_id;

    DELETE FROM public.blocks b WHERE b.content_object_id = p_piece_id
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(e.blocks) x WHERE (x->>'id')::uuid = b.id);

    INSERT INTO public.blocks (id, content_object_id, "order", type, content, semantic_role,
      mode_visibility, monetization_eligible, is_nsfw)
    SELECT coalesce((x->>'id')::uuid, gen_random_uuid()), p_piece_id, n - 1,
      (x->>'type')::public.block_type, coalesce(x->'content', '{}'::jsonb), x->>'semantic_role',
      coalesce(x->'mode_visibility', '{}'::jsonb), coalesce((x->>'monetization_eligible')::boolean, false),
      coalesce((x->>'is_nsfw')::boolean, false)
    FROM jsonb_array_elements(e.blocks) WITH ORDINALITY t(x, n)
    ON CONFLICT (id) DO UPDATE SET "order" = excluded."order", type = excluded.type,
      content = excluded.content, semantic_role = excluded.semantic_role,
      mode_visibility = excluded.mode_visibility,
      monetization_eligible = excluded.monetization_eligible, is_nsfw = excluded.is_nsfw;
  END IF;

  IF e.meta IS NOT NULL THEN
    UPDATE public.content_objects SET
      title = coalesce(e.meta->>'title', title),
      summary = CASE WHEN e.meta ? 'summary' THEN e.meta->>'summary' ELSE summary END,
      canonical_thesis = CASE WHEN e.meta ? 'canonical_thesis' THEN e.meta->>'canonical_thesis' ELSE canonical_thesis END,
      cover_image_url = CASE WHEN e.meta ? 'cover_image_url' THEN e.meta->>'cover_image_url' ELSE cover_image_url END,
      tags = CASE WHEN jsonb_typeof(e.meta->'tags') = 'array'
        THEN ARRAY(SELECT jsonb_array_elements_text(e.meta->'tags')) ELSE tags END
    WHERE id = p_piece_id;
  END IF;

  DELETE FROM public.piece_pending_edits WHERE piece_id = p_piece_id;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.apply_piece_update(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_piece_update(uuid) TO service_role;
