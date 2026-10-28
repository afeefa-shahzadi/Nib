-- handle_new_user() existed but no migration attached it to auth.users, so a
-- database built from migrations (local, CI) created users without profiles.
-- Idempotent: replaces the standard Supabase-named trigger if prod already has it.
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
