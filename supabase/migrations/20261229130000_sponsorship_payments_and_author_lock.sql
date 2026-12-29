-- 1. Paid sponsorships. createSponsorshipOrder / activateSponsorship /
--    reverseSponsorship read and write these columns, but no migration ever
--    created them, so every paid sponsorship insert would fail.
ALTER TABLE public.sponsorships
  ADD COLUMN IF NOT EXISTS amount_paise integer,
  ADD COLUMN IF NOT EXISTS razorpay_order_id text,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id text;
CREATE UNIQUE INDEX IF NOT EXISTS sponsorships_razorpay_order_id_key
  ON public.sponsorships (razorpay_order_id) WHERE razorpay_order_id IS NOT NULL;

-- 2. A piece's author can't be changed through the API. The UPDATE policy has
--    no WITH CHECK, so its USING clause is reused for the new row; that lets a
--    co-author or org member who can edit a piece set author_id to themselves.
--    RLS can't compare old and new rows, so a trigger does. The service role
--    (server actions, admin tools) is exempt.
CREATE OR REPLACE FUNCTION private.lock_content_author()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.author_id IS DISTINCT FROM OLD.author_id
     AND coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
    RAISE EXCEPTION 'A piece''s author can''t be changed.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lock_content_author ON public.content_objects;
CREATE TRIGGER lock_content_author
  BEFORE UPDATE OF author_id ON public.content_objects
  FOR EACH ROW EXECUTE FUNCTION private.lock_content_author();
