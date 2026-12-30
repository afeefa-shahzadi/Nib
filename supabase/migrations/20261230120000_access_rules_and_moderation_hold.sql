-- Close direct REST access that skipped the app's own checks.
--
-- Every app write to the tables below goes through a server action on the
-- service-role client, so signed-in users need no direct write access. Reads
-- stay open only for rows the reader could open in the app (realtime needs a
-- SELECT policy).
--
-- Apply this BEFORE deploying the code that writes content_objects.moderation_hold.

-- ---------- helpers ----------

-- Mirrors canAccessRoom in actions/debate.ts. Definer, so reading debate_rooms
-- from its own policy doesn't recurse.
CREATE OR REPLACE FUNCTION private.can_read_debate_room(p_room_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.debate_rooms r
    WHERE r.id = p_room_id
      AND (
        r.is_public
        OR r.access_mode = 'public'
        OR (r.access_mode <> 'org' AND r.created_by = (SELECT auth.uid()))
        OR (r.access_mode = 'invite' AND EXISTS (
          SELECT 1 FROM public.debate_room_invites i
          WHERE i.room_id = r.id AND i.user_id = (SELECT auth.uid())))
        OR (r.access_mode = 'org' AND EXISTS (
          SELECT 1 FROM public.org_members m
          WHERE m.org_id = r.org_id AND m.user_id = (SELECT auth.uid())))
        OR (r.access_mode = 'tier' AND EXISTS (
          SELECT 1 FROM public.memberships m
          WHERE m.tier_id = r.required_tier_id AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'))
        OR (r.access_mode = 'members' AND EXISTS (
          SELECT 1 FROM public.memberships m
          WHERE m.author_id = r.created_by AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'))
      )
  )
$$;

-- May the caller read this piece's body (and so its responses)?
CREATE OR REPLACE FUNCTION private.can_read_piece(p_piece_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.content_objects c
    WHERE c.id = p_piece_id
      AND (
        c.author_id = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1 FROM public.piece_coauthors a
          WHERE a.piece_id = c.id AND a.user_id = (SELECT auth.uid()))
        OR (c.status = 'published' AND c.visibility = 'public')
        OR (c.status = 'published' AND c.visibility = 'members_only' AND EXISTS (
          SELECT 1 FROM public.memberships m
          WHERE m.author_id = c.author_id AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'))
      )
  )
$$;

CREATE OR REPLACE FUNCTION private.is_restricted(p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_user_id AND p.restricted_until > now())
$$;

REVOKE ALL ON FUNCTION private.can_read_debate_room(uuid), private.can_read_piece(uuid), private.is_restricted(uuid) FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO anon, authenticated;
GRANT EXECUTE ON FUNCTION private.can_read_debate_room(uuid), private.can_read_piece(uuid), private.is_restricted(uuid)
  TO anon, authenticated, service_role;

-- ---------- saves and collections: private to their owner ----------
DROP POLICY IF EXISTS "saves_read" ON public.saves;
DROP POLICY IF EXISTS "saves_insert" ON public.saves;
DROP POLICY IF EXISTS "saves_update" ON public.saves;
DROP POLICY IF EXISTS "saves_delete" ON public.saves;
CREATE POLICY "saves_read" ON public.saves
  FOR SELECT USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "collections_read" ON public.collections;
DROP POLICY IF EXISTS "collections_insert" ON public.collections;
DROP POLICY IF EXISTS "collections_update" ON public.collections;
DROP POLICY IF EXISTS "collections_delete" ON public.collections;
CREATE POLICY "collections_read" ON public.collections
  FOR SELECT USING (is_public OR curator_id = (SELECT auth.uid()));

-- The subquery runs under collections' own policy above.
DROP POLICY IF EXISTS "collection_items_read" ON public.collection_items;
CREATE POLICY "collection_items_read" ON public.collection_items
  FOR SELECT USING (EXISTS (SELECT 1 FROM public.collections c WHERE c.id = collection_id));

-- ---------- debates ----------
DROP POLICY IF EXISTS "debate_rooms_read" ON public.debate_rooms;
DROP POLICY IF EXISTS "debate_rooms_insert" ON public.debate_rooms;
DROP POLICY IF EXISTS "debate_rooms_update" ON public.debate_rooms;
DROP POLICY IF EXISTS "debate_rooms_delete" ON public.debate_rooms;
CREATE POLICY "debate_rooms_read" ON public.debate_rooms
  FOR SELECT USING (private.can_read_debate_room(id));

DROP POLICY IF EXISTS "debate_messages_read" ON public.debate_messages;
DROP POLICY IF EXISTS "debate_messages_insert" ON public.debate_messages;
DROP POLICY IF EXISTS "debate_messages_update" ON public.debate_messages;
DROP POLICY IF EXISTS "debate_messages_delete" ON public.debate_messages;
CREATE POLICY "debate_messages_read" ON public.debate_messages
  FOR SELECT USING (private.can_read_debate_room(room_id));

DROP POLICY IF EXISTS "debate_room_invites_read" ON public.debate_room_invites;
DROP POLICY IF EXISTS "debate_room_invites_insert" ON public.debate_room_invites;
DROP POLICY IF EXISTS "debate_room_invites_update" ON public.debate_room_invites;
DROP POLICY IF EXISTS "debate_room_invites_delete" ON public.debate_room_invites;
CREATE POLICY "debate_room_invites_read" ON public.debate_room_invites
  FOR SELECT USING (user_id = (SELECT auth.uid()));

-- ---------- responses and claps ----------
DROP POLICY IF EXISTS "piece_responses_read" ON public.piece_responses;
DROP POLICY IF EXISTS "piece_responses_insert" ON public.piece_responses;
DROP POLICY IF EXISTS "piece_responses_update_own" ON public.piece_responses;
DROP POLICY IF EXISTS "piece_responses_pin_by_piece_author" ON public.piece_responses;
DROP POLICY IF EXISTS "piece_responses_delete_own" ON public.piece_responses;
CREATE POLICY "piece_responses_read" ON public.piece_responses
  FOR SELECT USING (private.can_read_piece(piece_id));

DROP POLICY IF EXISTS "Users can insert their own claps" ON public.piece_claps;
DROP POLICY IF EXISTS "Users can update their own claps" ON public.piece_claps;
DROP POLICY IF EXISTS "Users can delete their own claps" ON public.piece_claps;

-- ---------- pieces and blocks ----------
-- A published piece set to private is visible only to its author and team.
-- Members-only pieces keep a public title and summary (the join prompt).
DROP POLICY IF EXISTS "Unified permissive select" ON public.content_objects;
CREATE POLICY "Unified permissive select" ON public.content_objects
  FOR SELECT USING (
    (status = 'published' AND visibility IN ('public', 'members_only'))
    OR author_id = (SELECT auth.uid())
    OR org_id IN (SELECT m.org_id FROM public.org_members m WHERE m.user_id = (SELECT auth.uid()))
    OR private.is_piece_coauthor(id)
  );

-- Supporter-only blocks never leave through REST; the server gates them.
DROP POLICY IF EXISTS "Blocks are viewable by author or if parent is public" ON public.blocks;
CREATE POLICY "Blocks are viewable by author or if parent is public" ON public.blocks
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.content_objects c
      WHERE c.id = content_object_id
        AND (
          c.author_id = (SELECT auth.uid())
          OR private.is_piece_coauthor(c.id)
          OR (c.status = 'published' AND c.visibility = 'public' AND NOT coalesce(monetization_eligible, false))
        )
    )
  );

-- ---------- sponsorships: public card, private payment details ----------
REVOKE SELECT ON public.sponsorships FROM anon, authenticated;
GRANT SELECT (id, content_object_id, sponsor_name, sponsor_url, sponsor_logo_url, disclosure_text, status, ends_at, created_at)
  ON public.sponsorships TO anon, authenticated;

-- ---------- moderation hold ----------
-- Set by an admin takedown or a copyright removal, cleared only by an admin.
-- While it is set the author can't republish, edit or erase the piece.
ALTER TABLE public.content_objects
  ADD COLUMN IF NOT EXISTS moderation_hold text
  CHECK (moderation_hold IN ('takedown', 'dmca'));

ALTER TABLE public.moderation_actions DROP CONSTRAINT IF EXISTS moderation_actions_action_check;
ALTER TABLE public.moderation_actions ADD CONSTRAINT moderation_actions_action_check CHECK (action IN (
  'takedown_archived', 'takedown_deleted', 'dismissed', 'restored', 'strike',
  'restriction_lifted', 'dmca_disable', 'dmca_restore', 'comment_removed'));

-- Invoker on purpose: current_user is 'authenticated' only for a direct user
-- write, never for the service role or a definer function.
CREATE OR REPLACE FUNCTION private.enforce_moderation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN coalesce(NEW, OLD);
  END IF;
  IF TG_OP <> 'INSERT' AND OLD.moderation_hold IS NOT NULL THEN
    RAISE EXCEPTION 'This piece was removed by moderation and can''t be changed.' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF NEW.moderation_hold IS NOT NULL THEN
    RAISE EXCEPTION 'Only a moderator can hold a piece.' USING ERRCODE = '42501';
  END IF;
  IF NEW.status IN ('published', 'scheduled')
     AND (TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status)
     AND (private.is_restricted(NEW.author_id) OR private.is_restricted((SELECT auth.uid()))) THEN
    RAISE EXCEPTION 'Publishing is paused on this account.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_moderation ON public.content_objects;
CREATE TRIGGER enforce_moderation
  BEFORE INSERT OR UPDATE OR DELETE ON public.content_objects
  FOR EACH ROW EXECUTE FUNCTION private.enforce_moderation();

CREATE OR REPLACE FUNCTION private.piece_is_held(p_piece_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.content_objects WHERE id = p_piece_id AND moderation_hold IS NOT NULL)
$$;
REVOKE ALL ON FUNCTION private.piece_is_held(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.piece_is_held(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.enforce_block_hold()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND private.piece_is_held(CASE WHEN TG_OP = 'INSERT' THEN NEW.content_object_id ELSE OLD.content_object_id END) THEN
    RAISE EXCEPTION 'This piece was removed by moderation and can''t be changed.' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce(NEW, OLD);
END;
$$;
GRANT EXECUTE ON FUNCTION private.enforce_moderation(), private.enforce_block_hold() TO anon, authenticated, service_role;

DROP TRIGGER IF EXISTS enforce_block_hold ON public.blocks;
CREATE TRIGGER enforce_block_hold
  BEFORE INSERT OR UPDATE OR DELETE ON public.blocks
  FOR EACH ROW EXECUTE FUNCTION private.enforce_block_hold();

-- Hold pieces already taken down. Ones the author has since republished are
-- left alone for an admin to review.
UPDATE public.content_objects c
SET moderation_hold = CASE WHEN last.action = 'dmca_disable' THEN 'dmca' ELSE 'takedown' END
FROM (
  SELECT DISTINCT ON (content_object_id) content_object_id, action
  FROM public.moderation_actions
  WHERE action IN ('takedown_archived', 'takedown_deleted', 'restored', 'dmca_disable', 'dmca_restore')
  ORDER BY content_object_id, created_at DESC
) last
WHERE last.content_object_id = c.id
  AND last.action IN ('takedown_archived', 'takedown_deleted', 'dmca_disable')
  AND c.status <> 'published'
  AND c.moderation_hold IS NULL;

NOTIFY pgrst, 'reload schema';
