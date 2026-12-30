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
INSERT INTO public.piece_pending_edits (piece_id, blocks) SELECT pub, '[{"type":"paragraph","content":{"text":"unfinished"}}]' FROM ids;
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
SELECT 'guest: unpublished edits hidden', NOT has_table_privilege('public.piece_pending_edits', 'SELECT') UNION ALL
SELECT 'guest: cannot apply edits', NOT has_function_privilege('public.apply_piece_update(uuid)', 'EXECUTE') UNION ALL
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
INSERT INTO result SELECT 'stranger: unpublished edits hidden', NOT EXISTS (SELECT 1 FROM public.piece_pending_edits);

SELECT set_config('request.jwt.claims', json_build_object('role','authenticated','sub',author)::text, true) FROM ids;
INSERT INTO result SELECT 'author: ' || name, ok FROM ids, LATERAL (VALUES
  ('sees own invite room', EXISTS (SELECT 1 FROM public.debate_messages WHERE room_id = room)),
  ('reads own unpublished edits', EXISTS (SELECT 1 FROM public.piece_pending_edits WHERE piece_id = pub)),
  ('writes them only through the app', pg_temp.refused(format('UPDATE public.piece_pending_edits SET blocks = NULL WHERE piece_id = %L', pub))),
  ('applies them only through the app', NOT has_function_privilege('public.apply_piece_update(uuid)', 'EXECUTE')),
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

-- Update: keeps block ids, swaps text and details together, saves the old version, leaves nothing waiting.
CREATE TEMP TABLE kept AS SELECT id FROM public.blocks, ids WHERE content_object_id = pub AND "order" = 0;
UPDATE public.piece_pending_edits SET meta = '{"title":"Updated","tags":["x","y"],"summary":null}', blocks = jsonb_build_array(
  jsonb_build_object('type','heading','content',jsonb_build_object('text','new')),
  jsonb_build_object('id',(SELECT id FROM kept),'type','paragraph','content',jsonb_build_object('text','edited')))
WHERE piece_id = (SELECT pub FROM ids);
SET LOCAL ROLE service_role;
SELECT public.apply_piece_update((SELECT id FROM public.content_objects WHERE title = 'New' AND slug = id::text)) \gset applied_
RESET ROLE;
INSERT INTO result SELECT 'update: ' || name, ok FROM ids, LATERAL (VALUES
  ('text live in order', (SELECT array_agg(content->>'text' ORDER BY "order") FROM public.blocks WHERE content_object_id = pub) = ARRAY['new','edited']),
  ('block keeps its id', (SELECT content->>'text' FROM public.blocks WHERE id = (SELECT id FROM kept)) = 'edited'),
  ('details live', EXISTS (SELECT 1 FROM public.content_objects WHERE id = pub AND title = 'Updated' AND tags = ARRAY['x','y'])),
  ('old version kept', EXISTS (SELECT 1 FROM public.piece_versions WHERE piece_id = pub AND jsonb_array_length(blocks_snapshot) = 2 AND blocks_snapshot->0->'content'->>'text' = 'open')),
  ('nothing left waiting', NOT EXISTS (SELECT 1 FROM public.piece_pending_edits WHERE piece_id = pub))
) t(name, ok);

-- Reading events: who read what stays private, and nobody can forge a read.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', author, 'role', 'authenticated')::text, true) FROM ids \g /dev/null
INSERT INTO result SELECT 'author: cannot see who read a piece', pg_temp.refused('SELECT viewer_id FROM public.telemetry_events');
INSERT INTO result SELECT 'reader: cannot forge a read', pg_temp.refused(format('INSERT INTO public.telemetry_events (piece_id, content_object_id, event_type, event) VALUES (%L, %L, ''full_read'', ''full_read'')', pub, pub)) FROM ids;
RESET ROLE;

-- Whoever owns a new organization is in it, whichever path created it.
INSERT INTO public.organizations (slug, name, owner_id) SELECT 'org-' || pub, 'T', author FROM ids;
INSERT INTO result SELECT 'new organization: owner is a member', EXISTS (
  SELECT 1 FROM public.org_members m JOIN public.organizations o ON o.id = m.org_id
  WHERE o.slug = 'org-' || pub AND m.user_id = author AND m.role = 'owner') FROM ids;
INSERT INTO result SELECT 'no owner is outside their organization', NOT EXISTS (
  SELECT 1 FROM public.organizations o WHERE NOT EXISTS (
    SELECT 1 FROM public.org_members m WHERE m.org_id = o.id AND m.user_id = o.owner_id));

-- Admin user management: only a real admin, never another admin, always on the record.
CREATE FUNCTION pg_temp.fails(q text, why text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN EXECUTE q; RETURN false; EXCEPTION WHEN OTHERS THEN RETURN SQLERRM = why; END $$;
CREATE TEMP TABLE people AS SELECT
  (SELECT u.id FROM auth.users u JOIN public.profiles p ON p.id = u.id WHERE u.id NOT IN (SELECT user_id FROM public.user_roles WHERE role::text = 'admin') ORDER BY u.created_at LIMIT 1) AS target,
  (SELECT r.user_id FROM public.user_roles r JOIN auth.users u ON u.id = r.user_id WHERE r.role::text = 'admin' ORDER BY u.created_at LIMIT 1) AS boss;
GRANT SELECT ON people TO authenticated;
SET LOCAL ROLE authenticated;
INSERT INTO result SELECT 'user: cannot list people', pg_temp.refused('SELECT email FROM public.admin_find_users()');
INSERT INTO result SELECT 'user: cannot ban', pg_temp.refused(format('SELECT public.admin_set_user_access(%L, %L, ''ban'', NULL, ''x'')', boss, target)) FROM people;
RESET ROLE;
INSERT INTO result SELECT 'ban: caller must be an admin', pg_temp.fails(format('SELECT public.admin_set_user_access(%L, %L, ''ban'', NULL, ''x'')', target, target), 'not_admin') FROM people;
INSERT INTO result SELECT 'ban: admins are protected', pg_temp.fails(format('SELECT public.admin_set_user_access(%L, %L, ''ban'', NULL, ''x'')', boss, boss), 'target_is_admin') FROM people;
INSERT INTO result SELECT 'ban: needs a reason', pg_temp.fails(format('SELECT public.admin_set_user_access(%L, %L, ''ban'', NULL, '' '')', boss, target), 'reason_required') FROM people;
INSERT INTO auth.sessions (id, user_id, created_at, updated_at) SELECT gen_random_uuid(), target, now(), now() FROM people;
SELECT public.admin_set_user_access(boss, target, 'ban', NULL, 'spam') FROM people \g /dev/null
INSERT INTO result SELECT 'ban: signed out, blocked and recorded',
  NOT EXISTS (SELECT 1 FROM auth.sessions WHERE user_id = target)
  AND EXISTS (SELECT 1 FROM auth.users WHERE id = target AND banned_until > now() + interval '50 years' AND banned_until <> 'infinity')
  AND private.is_restricted(target)
  AND EXISTS (SELECT 1 FROM public.moderation_actions WHERE target_user_id = target AND moderator_id = boss AND action = 'banned' AND reason = 'spam') FROM people;
INSERT INTO result SELECT 'search: finds the banned person', EXISTS (SELECT 1 FROM public.admin_find_users('', 'limited') f WHERE f.id = target AND f.banned) FROM people;
SELECT public.admin_set_user_access(boss, target, 'restore') FROM people \g /dev/null
INSERT INTO result SELECT 'restore: ban and restriction both gone',
  NOT private.is_restricted(target) AND (SELECT banned_until IS NULL FROM auth.users WHERE id = target) FROM people;

-- Piece addresses: only the author, never one that is taken or still redirects, and old links are kept.
CREATE TEMP TABLE two AS SELECT a.id AS mine, a.author_id AS me, a.slug AS was,
  (SELECT b.id FROM public.content_objects b WHERE b.id <> a.id LIMIT 1) AS other
  FROM public.content_objects a WHERE a.published_at IS NOT NULL AND a.moderation_hold IS NULL AND a.status = 'published' LIMIT 1;
GRANT SELECT ON two TO authenticated;
SET LOCAL ROLE authenticated;
INSERT INTO result SELECT 'user: cannot call the address function', pg_temp.refused(format('SELECT public.set_piece_slug(%L, %L, ''qa-new-address'')', me, mine)) FROM two;
INSERT INTO result SELECT 'user: cannot call the reorder function', pg_temp.refused(format('SELECT public.reorder_collection(%L, %L, ''{}'')', me, mine)) FROM two;
INSERT INTO result SELECT 'user: cannot read old addresses', pg_temp.refused('SELECT slug FROM public.piece_old_slugs');
RESET ROLE;
INSERT INTO result SELECT 'address: only the author', pg_temp.fails(format('SELECT public.set_piece_slug(%L, %L, ''qa-new-address'')', gen_random_uuid(), mine), 'not_found') FROM two;
INSERT INTO result SELECT 'address: plain characters only', pg_temp.fails(format('SELECT public.set_piece_slug(%L, %L, ''../Admin'')', me, mine), 'bad_slug') FROM two;
INSERT INTO result SELECT 'address: not one in use', pg_temp.fails(format('SELECT public.set_piece_slug(%L, %L, %L)', me, mine, (SELECT slug FROM public.content_objects WHERE id = other AND slug ~ '^[a-z0-9-]{3,80}$')), 'taken') FROM two;
SELECT public.set_piece_slug(me, mine, 'qa-new-address') FROM two \g /dev/null
INSERT INTO result SELECT 'address: changed, old link kept',
  EXISTS (SELECT 1 FROM public.content_objects WHERE id = mine AND slug = 'qa-new-address' AND slug_custom)
  AND EXISTS (SELECT 1 FROM public.piece_old_slugs WHERE slug = was AND piece_id = mine) FROM two;
UPDATE public.content_objects SET moderation_hold = NULL WHERE id = (SELECT other FROM two);
INSERT INTO result SELECT 'address: not one that still redirects', pg_temp.fails(format('SELECT public.set_piece_slug(%L, %L, %L)', (SELECT author_id FROM public.content_objects WHERE id = other), other, was), 'taken') FROM two;
SELECT public.set_piece_slug(me, mine, was) FROM two \g /dev/null
INSERT INTO result SELECT 'address: can be taken back', NOT EXISTS (SELECT 1 FROM public.piece_old_slugs WHERE slug = was) FROM two;

-- Mute, block, topics and search.
SET LOCAL ROLE authenticated;
INSERT INTO result SELECT 'user: cannot read who blocked whom', pg_temp.refused('SELECT user_id FROM public.user_blocks');
INSERT INTO result SELECT 'user: cannot read topics or digest choices', pg_temp.refused('SELECT topics FROM public.reader_preferences');
INSERT INTO result SELECT 'user: cannot call the search function', pg_temp.refused('SELECT public.search_pieces(ARRAY[''a:*''])');
RESET ROLE;
CREATE TEMP TABLE pair AS SELECT a.id AS a, b.id AS b FROM public.profiles a, public.profiles b WHERE a.id <> b.id LIMIT 1;
DELETE FROM public.follows f USING pair WHERE f.author_id = a AND f.follower_id = b;
INSERT INTO public.user_blocks (user_id, target_id, kind) SELECT a, b, 'mute' FROM pair ON CONFLICT (user_id, target_id) DO UPDATE SET kind = 'mute';
INSERT INTO public.notifications (user_id, type, payload) SELECT a, 'reply', jsonb_build_object('sender_id', b, 'qa', 'muted') FROM pair;
INSERT INTO public.notifications (user_id, type, payload) SELECT a, 'payout', jsonb_build_object('sender_id', b, 'qa', 'money') FROM pair;
INSERT INTO public.notifications (user_id, type, payload) SELECT b, 'reply', jsonb_build_object('sender_id', a, 'qa', 'other way') FROM pair;
INSERT INTO result SELECT 'mute: no notifications from them, everything else arrives',
  (SELECT array_agg(payload->>'qa' ORDER BY payload->>'qa') FROM public.notifications WHERE payload ? 'qa') = ARRAY['money', 'other way'];
INSERT INTO public.follows (author_id, follower_id) SELECT a, b FROM pair;
INSERT INTO result SELECT 'mute: they can still follow', EXISTS (SELECT 1 FROM public.follows, pair WHERE author_id = a AND follower_id = b);
DELETE FROM public.follows f USING pair WHERE f.author_id = a AND f.follower_id = b;
UPDATE public.user_blocks SET kind = 'block' FROM pair WHERE user_id = a AND target_id = b;
INSERT INTO result SELECT 'block: they cannot follow', pg_temp.fails(format('INSERT INTO public.follows (author_id, follower_id) VALUES (%L, %L)', a, b), 'blocked') FROM pair;
-- One piece whose text holds a made-up word; hide it each way it can be hidden.
CREATE TEMP TABLE sp AS SELECT c.id AS piece, (SELECT b.id FROM public.blocks b WHERE b.content_object_id = c.id LIMIT 1) AS block
  FROM public.content_objects c WHERE c.status = 'published' AND c.visibility = 'public' AND c.is_nsfw IS NOT TRUE AND c.moderation_hold IS NULL
  AND EXISTS (SELECT 1 FROM public.blocks b WHERE b.content_object_id = c.id) LIMIT 1;
CREATE FUNCTION pg_temp.found(VARIADIC words text[]) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS (SELECT 1 FROM public.search_pieces(words) f JOIN sp ON sp.piece = f) $$;
UPDATE public.blocks SET content = '{"html":"<p>The zyzzogeton hides</p>","text":"","answer":"qwyjibo"}', monetization_eligible = false, is_nsfw = false WHERE id = (SELECT block FROM sp);
INSERT INTO result SELECT 'search: finds article text', pg_temp.found('zyzzoget:*');
INSERT INTO result SELECT 'search: small words are ignored', pg_temp.found('the:*', 'zyzzogeton:*');
INSERT INTO result SELECT 'search: every word must match', NOT pg_temp.found('zyzzogeton:*', 'nosuchwordhere:*');
INSERT INTO result SELECT 'search: never gives away an answer', NOT pg_temp.found('qwyjibo:*');
UPDATE public.blocks SET monetization_eligible = true WHERE id = (SELECT block FROM sp);
INSERT INTO result SELECT 'search: not supporters-only text', NOT pg_temp.found('zyzzogeton:*');
UPDATE public.blocks SET monetization_eligible = false, is_nsfw = true WHERE id = (SELECT block FROM sp);
INSERT INTO result SELECT 'search: not mature text', NOT pg_temp.found('zyzzogeton:*');
UPDATE public.blocks SET is_nsfw = false WHERE id = (SELECT block FROM sp);
UPDATE public.content_objects SET visibility = 'members_only' WHERE id = (SELECT piece FROM sp);
INSERT INTO result SELECT 'search: not members-only pieces', NOT pg_temp.found('zyzzogeton:*');
UPDATE public.content_objects SET visibility = 'public', status = 'draft' WHERE id = (SELECT piece FROM sp);
INSERT INTO result SELECT 'search: not drafts', NOT pg_temp.found('zyzzogeton:*');

SELECT CASE WHEN ok THEN 'pass ' ELSE 'FAIL ' END || name FROM result ORDER BY ok, name;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM result WHERE ok IS NOT TRUE) THEN RAISE EXCEPTION 'access rules: % open', (SELECT count(*) FROM result WHERE ok IS NOT TRUE); END IF;
END $$;
ROLLBACK;
