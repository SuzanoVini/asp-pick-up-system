-- More of the gym's cancellations as the pick-up section writes them. The gym's real table already
-- has these (its month can't be empty). Standalone only: never synced into the gym app.
ALTER TABLE public.cancellations
  ADD COLUMN IF NOT EXISTS month text,
  ADD COLUMN IF NOT EXISTS year integer,
  ADD COLUMN IF NOT EXISTS reason text,
  ADD COLUMN IF NOT EXISTS undone_reason text CHECK (undone_reason IN ('returned', 'replaced'));
CREATE UNIQUE INDEX IF NOT EXISTS idx_cancellations_unique_name_date
  ON public.cancellations (name_normalized, date);
