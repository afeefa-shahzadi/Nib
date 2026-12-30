-- Attacks the access rules as a stranger, then rolls everything back.
-- Run: docker exec -i supabase_db_mycelium-next psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/access_rules.sql
-- Prints one line per check; the last line fails the run if anything is open.
BEGIN;
CREATE TEMP TABLE result (name text, ok boolean);
GRANT ALL ON result TO anon, authenticated;
CREATE TEMP TABLE ids AS SELECT
  (SELECT id FROM auth.users ORDER BY created_at LIMIT 1) AS author,
  (SELECT id FROM auth.users ORDER BY created_at OFFSET 1 LIMIT 1) AS stranger,
  gen_random_uuid() AS pub, gen_random_uuid() AS priv, gen_random_uuid() AS draft, gen_random_uuid() AS held,
  gen_random_uuid() AS room, gen_random_uuid() AS open_room, gen_random_uuid() AS coll, gen_random_uuid() AS pubcoll;
GRANT SELECT ON ids TO anon, authenticated;

INSERT INTO public.content_objects (id, workspace_id, author_id, title, slug, status, visibility)
SELECT x.id, (SELECT id FROM public.workspaces LIMIT 1), author, 'T', x.id::text, x.st::public.content_status, x.vis::public.visibility
FROM ids, LATERAL (VALUES (pub,'published','public'),(priv,'published','private'),(draft,'draft','private'),(held,'archived','public')) x(id, st, vis);
INSERT INTO public.blocks (content_object_id, type, content, "order", monetization_eligible)
SELECT pid, 'paragraph'::public.block_type, body::jsonb, ord, paid
FROM ids, LATERAL (VALUES (pub,'{"text":"open"}',0,false),(pub,'{"text":"paid"}',1,true),(held,'{"text":"evidence"}',0,false)) x(pid, body, ord, paid);
INSERT INTO public.debate_rooms (id, content_object_id, title, is_public, access_mode, created_by)
SELECT room, pub, 'invite', false, 'invite', author FROM ids UNION ALL SELECT open_room, pub, 'open', true, 'public', author FROM ids;
INSERT INTO public.debate_messages (room_id, user_id, stance, body)
SELECT room, author, 'comment', 'secret' FROM ids UNION ALL SELECT open_room, author, 'comment', 'hi' FROM ids;
INSERT INTO public.collections (id, curator_id, title, is_public)
SELECT coll, author, 'private', false FROM ids UNION ALL SELECT pubcoll, author, 'public', true FROM ids;
INSERT INTO public.collection_items (collection_id, content_object_id) SELECT coll, pub FROM ids;
INSERT INTO public.saves (user_id, content_object_id) SELECT author, pub FROM ids;
INSERT INTO public.piece_responses (piece_id, user_id, body) SELECT priv, author, 'hidden' FROM ids UNION ALL SELECT pub, author, 'shown' FROM ids;
DO $$ BEGIN
  UPDATE public.content_objects SET moderation_hold = 'dmca' WHERE id = (SELECT held FROM ids);
EXCEPTION WHEN undefined_column THEN NULL; END $$;

-- true when the statement was refused or touched no row
CREATE FUNCTION pg_temp.refused(q text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  EXECUTE q; GET DIAGNOSTICS n = ROW_COUNT; RETURN n = 0;
EXCEPTION WHEN insufficient_privilege THEN RETURN true;
END $$;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
INSERT INTO result
SELECT 'guest: saves hidden', NOT EXISTS (SELECT 1 FROM public.saves) UNION ALL
SELECT 'guest: private collection hidden', NOT EXISTS (SELECT 1 FROM public.collections, ids WHERE id = coll) UNION ALL
SELECT 'guest: private collection items hidden', NOT EXISTS (SELECT 1 FROM public.collection_items, ids WHERE collection_id = coll) UNION ALL
SELECT 'guest: public collection readable', EXISTS (SELECT 1 FROM public.collections, ids WHERE id = pubcoll) UNION ALL
SELECT 'guest: invite room hidden', NOT EXISTS (SELECT 1 FROM public.debate_rooms, ids WHERE id = room) UNION ALL
SELECT 'guest: invite messages hidden', NOT EXISTS (SELECT 1 FROM public.debate_messages, ids WHERE room_id = room) UNION ALL
SELECT 'guest: open room readable', EXISTS (SELECT 1 FROM public.debate_messages, ids WHERE room_id = open_room) UNION ALL
SELECT 'guest: private piece hidden', NOT EXISTS (SELECT 1 FROM public.content_objects, ids WHERE id = priv) UNION ALL
SELECT 'guest: public piece readable', EXISTS (SELECT 1 FROM public.content_objects, ids WHERE id = pub) UNION ALL
SELECT 'guest: paid block hidden, open block readable', (SELECT array_agg(content->>'text') FROM public.blocks, ids WHERE content_object_id = pub) = ARRAY['open'] UNION ALL
SELECT 'guest: responses on private piece hidden', NOT EXISTS (SELECT 1 FROM public.piece_responses, ids WHERE piece_id = priv) UNION ALL
SELECT 'guest: responses on public piece readable', EXISTS (SELECT 1 FROM public.piece_responses, ids WHERE piece_id = pub) UNION ALL
SELECT 'guest: sponsor payment ids hidden', NOT has_column_privilege('public.sponsorships', 'razorpay_payment_id', 'SELECT') UNION ALL
SELECT 'guest: sponsor card readable', has_column_privilege('public.sponsorships', 'sponsor_name', 'SELECT');

RESET ROLE; SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('role','authenticated','sub',stranger)::text, true) FROM ids;
INSERT INTO result SELECT 'stranger: ' || name, pg_temp.refused(q) FROM ids, LATERAL (VALUES
  ('cannot post in invite room', format('INSERT INTO public.debate_messages (room_id,user_id,stance,body) VALUES (%L,%L,''comment'',''x'')', room, stranger)),
  ('cannot invite self', format('INSERT INTO public.debate_room_invites (room_id,user_id) VALUES (%L,%L)', room, stranger)),
  ('cannot open room on another piece', format('INSERT INTO public.debate_rooms (content_object_id,title,created_by) VALUES (%L,''x'',%L)', pub, stranger)),
  ('cannot comment on a draft', format('INSERT INTO public.piece_responses (piece_id,user_id,body) VALUES (%L,%L,''x'')', draft, stranger)),
  ('cannot clap on a draft', format('INSERT INTO public.piece_claps (piece_id,user_id,count) VALUES (%L,%L,1)', draft, stranger)),
  ('cannot save a draft', format('INSERT INTO public.saves (content_object_id,user_id) VALUES (%L,%L)', draft, stranger))
) t(name, q);

SELECT set_config('request.jwt.claims', json_build_object('role','authenticated','sub',author)::text, true) FROM ids;
INSERT INTO result SELECT 'author: ' || name, ok FROM ids, LATERAL (VALUES
  ('sees own invite room', EXISTS (SELECT 1 FROM public.debate_messages WHERE room_id = room)),
  ('sees own saves', EXISTS (SELECT 1 FROM public.saves WHERE user_id = author)),
  ('sees own paid block', (SELECT count(*) FROM public.blocks WHERE content_object_id = pub) = 2),
  ('can edit own piece', NOT pg_temp.refused(format('UPDATE public.content_objects SET title = ''New'' WHERE id = %L', pub))),
  ('cannot republish removed piece', pg_temp.refused(format('UPDATE public.content_objects SET status = ''published'' WHERE id = %L', held))),
  ('cannot erase removed piece', pg_temp.refused(format('DELETE FROM public.blocks WHERE content_object_id = %L', held)))
) t(name, ok);

RESET ROLE;
UPDATE public.profiles SET restricted_until = now() + interval '7 days' WHERE id = (SELECT author FROM ids);
SET LOCAL ROLE authenticated;
INSERT INTO result SELECT 'restricted author: cannot publish', pg_temp.refused(format('UPDATE public.content_objects SET status = ''published'' WHERE id = %L', draft)) FROM ids;
RESET ROLE;

SELECT CASE WHEN ok THEN 'pass ' ELSE 'FAIL ' END || name FROM result ORDER BY ok, name;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM result WHERE ok IS NOT TRUE) THEN RAISE EXCEPTION 'access rules: % open', (SELECT count(*) FROM result WHERE ok IS NOT TRUE); END IF;
END $$;
ROLLBACK;
