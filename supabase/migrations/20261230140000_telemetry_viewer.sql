-- Reading quests, the lifetime "pieces read" count and follower retention all
-- look up reading events by reader, but the table never had a reader column.
--
-- Apply this BEFORE deploying the code that uses it: with the code live and no
-- column, reading events fail to save.

ALTER TABLE public.telemetry_events
  ADD COLUMN IF NOT EXISTS viewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_telemetry_events_viewer
  ON public.telemetry_events (viewer_id, event, created_at) WHERE viewer_id IS NOT NULL;

-- Who read what is private, even from the author. Authors could select these
-- rows directly, and anyone could insert or forge them. Every real read and
-- write goes through a server action, so close direct access.
REVOKE ALL ON public.telemetry_events FROM anon, authenticated;
DROP POLICY IF EXISTS "Anyone can insert telemetry" ON public.telemetry_events;
DROP POLICY IF EXISTS "Authors can view telemetry for own content" ON public.telemetry_events;
