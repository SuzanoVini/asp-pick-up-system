-- The gym's members table as the pick-up section reads it (name, roster status, plan), so the
-- waitlist's "same name as a gym member" tag works and is tested here. The gym's real table already
-- has these columns and lets signed-in users read it. Standalone only: never synced into the gym app.
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS name text,
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS membership_type text;

GRANT SELECT ON public.members TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'members' AND policyname = 'Owners can read members'
  ) THEN
    CREATE POLICY "Owners can read members" ON public.members FOR SELECT USING (public.is_owner());
  END IF;
END
$$;
