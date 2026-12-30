-- Admin user management: find people, suspend or ban them, and keep a record of who did what.
-- Apply this BEFORE deploying the code that calls these functions.

-- ---------- audit log: who an action was about ----------
ALTER TABLE public.moderation_actions
  ADD COLUMN IF NOT EXISTS target_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS moderation_actions_target_idx
  ON public.moderation_actions (target_user_id, created_at DESC) WHERE target_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS moderation_actions_created_idx ON public.moderation_actions (created_at DESC);

ALTER TABLE public.moderation_actions DROP CONSTRAINT IF EXISTS moderation_actions_action_check;
ALTER TABLE public.moderation_actions ADD CONSTRAINT moderation_actions_action_check CHECK (action IN (
  'takedown_archived', 'takedown_deleted', 'dismissed', 'restored', 'strike',
  'restriction_lifted', 'dmca_disable', 'dmca_restore', 'comment_removed',
  'suspended', 'banned', 'appeal_denied'));

-- A takedown is about the piece's author. Older strikes don't say who they were for, so they stay blank.
UPDATE public.moderation_actions a SET target_user_id = c.author_id
FROM public.content_objects c
WHERE c.id = a.content_object_id AND a.target_user_id IS NULL
  AND a.action IN ('takedown_archived', 'takedown_deleted', 'restored');

-- ---------- search ----------
CREATE OR REPLACE FUNCTION public.admin_find_users(p_query text DEFAULT '', p_status text DEFAULT 'all', p_limit int DEFAULT 50)
RETURNS TABLE (
  id uuid, handle text, display_name text, avatar_url text, email text, created_at timestamptz,
  last_sign_in_at timestamptz, strikes int, restricted_until timestamptz, restricted_reason text,
  banned boolean, is_admin boolean, pieces bigint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH q AS (SELECT lower(ltrim(btrim(coalesce(p_query, '')), '@')) AS term)
  SELECT p.id, p.handle, p.display_name, p.avatar_url, u.email::text, u.created_at, u.last_sign_in_at,
    p.strikes, p.restricted_until, p.restricted_reason,
    coalesce(u.banned_until > now(), false),
    EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id AND r.role::text = 'admin'),
    (SELECT count(*) FROM public.content_objects c WHERE c.author_id = p.id AND c.status = 'published')
  FROM public.profiles p JOIN auth.users u ON u.id = p.id, q
  WHERE (q.term = ''
      OR strpos(lower(p.handle), q.term) > 0
      OR strpos(lower(p.display_name), q.term) > 0
      OR strpos(lower(u.email), q.term) > 0
      OR p.id::text = q.term)
    AND (p_status <> 'limited' OR p.restricted_until > now() OR u.banned_until > now())
  ORDER BY (lower(p.handle) = q.term) DESC NULLS LAST, u.created_at DESC
  LIMIT least(greatest(p_limit, 1), 100)
$$;

-- ---------- suspend, ban, restore ----------
-- One transaction, so an account never changes without its line in the audit log.
--   suspend: can sign in and read; can't publish, post or withdraw until p_until ('infinity' = until lifted)
--   ban:     signed out everywhere and can't sign in again
--   restore: clears both, the strikes and any open appeal
CREATE OR REPLACE FUNCTION public.admin_set_user_access(
  p_admin uuid, p_user uuid, p_action text, p_until timestamptz DEFAULT NULL, p_reason text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reason text := nullif(btrim(p_reason), '');
  v_banned boolean;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_admin AND role::text = 'admin') THEN
    RAISE EXCEPTION 'not_admin';
  END IF;
  SELECT coalesce(banned_until > now(), false) INTO v_banned FROM auth.users WHERE id = p_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'no_user'; END IF;

  IF p_action = 'restore' THEN
    UPDATE public.profiles SET restricted_until = NULL, restricted_reason = NULL, strikes = 0 WHERE id = p_user;
    UPDATE auth.users SET banned_until = NULL WHERE id = p_user;
    UPDATE public.restriction_appeals SET status = 'lifted', reviewed_by = p_admin, reviewed_at = now()
      WHERE user_id = p_user AND status = 'pending';
    INSERT INTO public.moderation_actions (moderator_id, target_user_id, action, reason)
      VALUES (p_admin, p_user, 'restriction_lifted', v_reason);
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_user AND role::text = 'admin') THEN
    RAISE EXCEPTION 'target_is_admin';
  END IF;
  IF v_reason IS NULL THEN RAISE EXCEPTION 'reason_required'; END IF;

  IF p_action = 'suspend' THEN
    IF v_banned THEN RAISE EXCEPTION 'already_banned'; END IF;
    IF p_until IS NULL OR p_until <= now() THEN RAISE EXCEPTION 'until_required'; END IF;
    UPDATE public.profiles SET restricted_until = p_until, restricted_reason = v_reason WHERE id = p_user;
    INSERT INTO public.moderation_actions (moderator_id, target_user_id, action, reason)
      VALUES (p_admin, p_user, 'suspended',
        CASE WHEN p_until = 'infinity' THEN 'Until lifted: ' ELSE 'Until ' || to_char(p_until, 'DD Mon YYYY') || ': ' END || v_reason);
  ELSIF p_action = 'ban' THEN
    UPDATE public.profiles SET restricted_until = 'infinity', restricted_reason = v_reason WHERE id = p_user;
    -- Far future, not 'infinity': the sign-in service can't read an infinite date.
    UPDATE auth.users SET banned_until = now() + interval '100 years' WHERE id = p_user;
    DELETE FROM auth.sessions WHERE user_id = p_user;
    INSERT INTO public.moderation_actions (moderator_id, target_user_id, action, reason)
      VALUES (p_admin, p_user, 'banned', v_reason);
  ELSE
    RAISE EXCEPTION 'unknown_action';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_find_users(text, text, int),
  public.admin_set_user_access(uuid, uuid, text, timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_find_users(text, text, int),
  public.admin_set_user_access(uuid, uuid, text, timestamptz, text) TO service_role;

-- Fail here, not on the first ban, if this database won't let the functions reach the sign-in tables.
DO $$ BEGIN
  IF NOT (has_table_privilege('auth.users', 'SELECT, UPDATE') AND has_table_privilege('auth.sessions', 'DELETE')) THEN
    RAISE EXCEPTION 'The migration role cannot ban users: it needs UPDATE on auth.users and DELETE on auth.sessions';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
