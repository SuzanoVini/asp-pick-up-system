-- New Supabase projects no longer give the API roles access to new tables, and the stand-in
-- user_profiles table from 20260101000000 never granted any. Without this, a signed-in owner
-- cannot read their own role and lands on "No access". Row Level Security still limits each
-- user to their own profile. Standalone only, like the stub: never synced into the gym app.
GRANT SELECT ON public.user_profiles TO authenticated;
GRANT ALL ON public.user_profiles TO service_role;
