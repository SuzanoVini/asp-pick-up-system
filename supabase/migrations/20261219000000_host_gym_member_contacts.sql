-- The gym's members also carry an email and a phone; the waitlist's "Gym member" tag needs one of
-- them to match as well as the name. The gym's real table already has both. Standalone only:
-- never synced into the gym app.
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS phone text;
