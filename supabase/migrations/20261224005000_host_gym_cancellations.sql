-- The gym's cancellations, sign-ups and Zen Planner people as the pick-up section reads them, so
-- the link between the two is tested here. The gym's real tables already exist and hold more.
-- Standalone only: never synced into the gym app.
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS name_normalized text GENERATED ALWAYS AS (lower(trim(both from name))) STORED,
  ADD COLUMN IF NOT EXISTS birth_date text,
  ADD COLUMN IF NOT EXISTS zp_person_id text UNIQUE;

CREATE TABLE IF NOT EXISTS public.cancellations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  name_normalized text GENERATED ALWAYS AS (lower(trim(both from name))) STORED,
  date date,
  source text DEFAULT 'manual',
  kind text CHECK (kind IN ('left', 'asp_ended', 'regular_ended', 'plan_change')),
  zp_person_id text,
  received_on date,
  details_done_at timestamptz,
  undone_on date,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE public.cancellations ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.signups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  membership text,
  membership_date date
);
ALTER TABLE public.signups ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.zenplanner_people (
  person_id text PRIMARY KEY,
  name text NOT NULL,
  birth_date date,
  status text NOT NULL,
  status_since timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  returned_at timestamptz,
  last_event_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.zenplanner_people ENABLE ROW LEVEL SECURITY;
