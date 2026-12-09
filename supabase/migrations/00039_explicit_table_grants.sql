-- Newer Supabase projects no longer grant table access to signed-in users by default. Grant it
-- here so the app works the same in any project. Row-level security still decides what each
-- person can see or change: only owners get anything.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_profiles TO authenticated;

DO $$
DECLARE
  v_table text;
BEGIN
  FOR v_table IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'asp\_%'
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', v_table);
  END LOOP;
END;
$$;
