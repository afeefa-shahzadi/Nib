-- Migration: Flair cosmetics — the first Insight Points sink.
-- Readers/authors spend non-cashable IP on a profile name colour. Ownership is
-- permanent (flair_owned); equipping an owned flair is free. Purchases are
-- recorded as negative insight_points rows, so the IP balance (SUM(points))
-- and leaderboard rank both fall by the amount spent.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS flair       TEXT,                 -- equipped flair id, null = none
  ADD COLUMN IF NOT EXISTS flair_owned TEXT[] DEFAULT '{}';  -- ids the user has bought
