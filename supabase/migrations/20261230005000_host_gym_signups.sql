-- More of the gym's sign-ups as the pick-up section writes them. The gym's real table already has
-- these. Standalone only: never synced into the gym app.
ALTER TABLE public.signups
  ADD COLUMN IF NOT EXISTS month text,
  ADD COLUMN IF NOT EXISTS first_payment_date date,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();
