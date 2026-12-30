-- Search inside article text, reader topics, weekly digest, mute and block, and invites that expire.
-- Apply this BEFORE deploying the code that uses it.

-- ---------- search inside articles ----------
-- Only words a reader sees. Answers and hints of exercises stay out, or a search could reveal them.
-- The cut keeps a huge block from failing to save (a search index entry has a size limit).
CREATE OR REPLACE FUNCTION private.block_words(content jsonb)
RETURNS tsvector LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = ''
AS $$
  SELECT to_tsvector('pg_catalog.english', left(concat_ws(' ',
    coalesce(nullif(content->>'html', ''), content->>'text'),
    content->>'caption', content->>'alt', content->>'quote', content->>'source', content->>'transcript', content->>'prompt'
  ), 200000))
$$;
CREATE OR REPLACE FUNCTION private.piece_words(title text, summary text, tags text[])
RETURNS tsvector LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = ''
AS $$
  SELECT to_tsvector('pg_catalog.english', concat_ws(' ', title, summary, array_to_string(tags, ' ')))
$$;
GRANT USAGE ON SCHEMA private TO service_role;
GRANT EXECUTE ON FUNCTION private.block_words(jsonb), private.piece_words(text, text, text[]) TO PUBLIC;

CREATE INDEX IF NOT EXISTS blocks_words_idx ON public.blocks USING gin (private.block_words(content))
  WHERE monetization_eligible IS NOT TRUE AND is_nsfw IS NOT TRUE;
CREATE INDEX IF NOT EXISTS content_objects_words_idx ON public.content_objects USING gin (private.piece_words(title, summary, tags))
  WHERE status = 'published' AND visibility = 'public';

-- Pieces where every word appears in the title, summary, topics or free text. Title matches come first.
-- Members-only pieces, supporters-only blocks, mature blocks and held pieces are never searched.
CREATE OR REPLACE FUNCTION public.search_pieces(terms text[], lim integer DEFAULT 30)
RETURNS SETOF uuid LANGUAGE sql STABLE SET search_path = ''
AS $$
  WITH q AS (
    SELECT ord, to_tsquery('pg_catalog.english', t) AS tq
    FROM unnest(terms[1:12]) WITH ORDINALITY AS u(t, ord)
    WHERE numnode(to_tsquery('pg_catalog.english', t)) > 0 -- "the", "and" match nothing
  ), hits AS (
    SELECT q.ord, h.id, h.head FROM q CROSS JOIN LATERAL (
      SELECT c.id, 1 AS head FROM public.content_objects c
      WHERE c.status = 'published' AND c.visibility = 'public'
        AND private.piece_words(c.title, c.summary, c.tags) @@ q.tq
      UNION ALL
      SELECT b.content_object_id, 0 FROM public.blocks b
      WHERE b.monetization_eligible IS NOT TRUE AND b.is_nsfw IS NOT TRUE
        AND private.block_words(b.content) @@ q.tq
    ) h
  )
  SELECT c.id FROM hits JOIN public.content_objects c ON c.id = hits.id
  WHERE c.status = 'published' AND c.visibility = 'public' AND c.is_nsfw IS NOT TRUE AND c.moderation_hold IS NULL
  GROUP BY c.id, c.published_at
  HAVING count(DISTINCT hits.ord) = (SELECT count(*) FROM q)
  ORDER BY count(DISTINCT hits.ord) FILTER (WHERE hits.head = 1) DESC, c.published_at DESC
  LIMIT least(greatest(lim, 1), 50)
$$;
REVOKE ALL ON FUNCTION public.search_pieces(text[], integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_pieces(text[], integer) TO service_role;

-- ---------- topics and digest ----------
-- Kept off profiles, which anyone can read.
CREATE TABLE IF NOT EXISTS public.reader_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  topics text[] NOT NULL DEFAULT '{}' CHECK (cardinality(topics) <= 20),
  weekly_digest boolean NOT NULL DEFAULT false,
  digest_sent_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reader_preferences_digest_idx ON public.reader_preferences (digest_sent_at NULLS FIRST) WHERE weekly_digest;
ALTER TABLE public.reader_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reader_preferences FROM anon, authenticated;
GRANT ALL ON public.reader_preferences TO service_role;

-- ---------- mute and block ----------
CREATE TABLE IF NOT EXISTS public.user_blocks (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('mute', 'block')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, target_id),
  CHECK (user_id <> target_id)
);
CREATE INDEX IF NOT EXISTS user_blocks_target_idx ON public.user_blocks (target_id);
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_blocks FROM anon, authenticated;
GRANT ALL ON public.user_blocks TO service_role;

-- One place for every notification, whichever code writes it. Notices about money or moderation have other types.
CREATE OR REPLACE FUNCTION private.drop_muted_notification()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.type IN ('mention', 'reply', 'response', 'clap', 'new_follower', 'recommended', 'new_piece') AND EXISTS (
    SELECT 1 FROM public.user_blocks
    WHERE user_id = NEW.user_id
      AND target_id::text = coalesce(NEW.payload->>'sender_id', NEW.payload->>'follower_id', NEW.payload->>'author_id')
  ) THEN RETURN NULL; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS drop_muted_notification ON public.notifications;
CREATE TRIGGER drop_muted_notification BEFORE INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION private.drop_muted_notification();

-- ---------- organization invites ----------
ALTER TABLE public.org_invites ADD COLUMN IF NOT EXISTS expires_at timestamptz NOT NULL DEFAULT now() + interval '14 days';

-- Follows can be written straight from the browser, so a block is enforced here as well.
CREATE OR REPLACE FUNCTION private.refuse_blocked_follow()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.user_blocks WHERE user_id = NEW.author_id AND target_id = NEW.follower_id AND kind = 'block')
  THEN RAISE EXCEPTION 'blocked'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS refuse_blocked_follow ON public.follows;
CREATE TRIGGER refuse_blocked_follow BEFORE INSERT ON public.follows
  FOR EACH ROW EXECUTE FUNCTION private.refuse_blocked_follow();
