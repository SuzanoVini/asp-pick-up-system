-- Schools not served yet, so the waitlist can measure them: a name, an address (to find on the map)
-- and a dismissal time. Each waitlist entry points at one school or one of these, never both. When the
-- first child is enrolled the school is created from it, and the record keeps a link to that school.

CREATE TABLE IF NOT EXISTS public.asp_school_prospects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (btrim(name) <> ''),
  address text NOT NULL CHECK (btrim(address) <> ''),
  lat numeric,
  lng numeric,
  dismissal_time time NOT NULL,
  -- Set once the school has been created from it: then it is only history.
  school_id uuid REFERENCES public.asp_schools(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  updated_by uuid REFERENCES auth.users(id)
);
ALTER TABLE public.asp_school_prospects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner_full_school_prospects" ON public.asp_school_prospects USING (public.is_owner());
GRANT ALL ON TABLE public.asp_school_prospects TO authenticated, service_role;
CREATE OR REPLACE TRIGGER set_asp_school_prospects_updated_at BEFORE UPDATE ON public.asp_school_prospects
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.asp_waitlist
  ADD COLUMN IF NOT EXISTS prospect_id uuid REFERENCES public.asp_school_prospects(id);

-- One school per entry: from the list, not served yet, or (older entries) typed.
UPDATE public.asp_waitlist SET school_name = NULL WHERE school_id IS NOT NULL;
ALTER TABLE public.asp_waitlist ADD CONSTRAINT asp_waitlist_one_school
  CHECK (num_nonnulls(school_id, prospect_id, school_name) <= 1);

-- An entry can't be pointed at a school-not-served-yet whose school already exists.
CREATE OR REPLACE FUNCTION public.asp_waitlist_live_prospect() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.prospect_id IS NOT NULL
    AND (TG_OP = 'INSERT' OR NEW.prospect_id IS DISTINCT FROM OLD.prospect_id) THEN
    -- Wait for an enrollment that is creating its school right now, then look again.
    PERFORM 1 FROM asp_school_prospects WHERE id = NEW.prospect_id FOR SHARE;
    IF EXISTS (
      SELECT 1 FROM asp_school_prospects WHERE id = NEW.prospect_id AND school_id IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'That school is now in the list: pick it instead';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER asp_waitlist_live_prospect BEFORE INSERT OR UPDATE OF prospect_id
  ON public.asp_waitlist FOR EACH ROW EXECUTE FUNCTION public.asp_waitlist_live_prospect();
REVOKE ALL ON FUNCTION public.asp_waitlist_live_prospect() FROM PUBLIC, anon, authenticated;

-- Owners keep the drive times they look up, so the same leg is never asked for twice.
CREATE POLICY "owner_insert_distance_cache" ON public.asp_distance_cache
  FOR INSERT WITH CHECK (public.is_owner());
CREATE POLICY "owner_update_distance_cache" ON public.asp_distance_cache
  FOR UPDATE USING (public.is_owner()) WITH CHECK (public.is_owner());

-- Enrolling from the waitlist: a school the owner picks wins (only this entry moves); else the entry's
-- school; else the school is created from the entry's school-not-served-yet, and every entry waiting
-- for it moves to that school. Typed-only entries must be linked to a school first.
-- The form now also sends the school the entry had when it was opened (p_opened).
DROP FUNCTION IF EXISTS public.asp_enroll_from_waitlist(uuid, jsonb, jsonb, jsonb);
CREATE OR REPLACE FUNCTION public.asp_enroll_from_waitlist(
  p_waitlist_id uuid, p_student jsonb, p_enrollment jsonb, p_guardians jsonb, p_opened jsonb
) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_entry asp_waitlist%ROWTYPE;
  v_first asp_waitlist%ROWTYPE;
  v_prospect asp_school_prospects%ROWTYPE;
  v_school uuid := NULLIF(p_student->>'school_id', '')::uuid;
  v_student uuid;
BEGIN
  PERFORM public.asp_require_rpc_role();
  SELECT * INTO v_first FROM asp_waitlist WHERE id = p_waitlist_id;
  -- Lock order everywhere: the school-not-served-yet first, then the entry. It is the one the form
  -- was opened with, even if another enrollment has already created its school.
  IF COALESCE(NULLIF(p_opened->>'prospect_id', '')::uuid, v_first.prospect_id) IS NOT NULL THEN
    SELECT * INTO v_prospect FROM asp_school_prospects
    WHERE id = COALESCE(NULLIF(p_opened->>'prospect_id', '')::uuid, v_first.prospect_id)
      FOR NO KEY UPDATE;
  END IF;
  SELECT * INTO v_entry FROM asp_waitlist WHERE id = p_waitlist_id FOR UPDATE;
  IF NOT FOUND OR v_entry.status NOT IN ('waiting', 'offered') THEN
    RAISE EXCEPTION 'This entry is no longer waiting';
  END IF;
  -- Its school changed since the form was opened: fine only when another enrollment just created
  -- the school this entry was waiting for; anything else means the form is out of date.
  IF (v_entry.school_id, v_entry.prospect_id, v_entry.school_name) IS DISTINCT FROM (
      NULLIF(p_opened->>'school_id', '')::uuid, NULLIF(p_opened->>'prospect_id', '')::uuid,
      NULLIF(p_opened->>'school_name', ''))
    AND NOT (v_prospect.school_id IS NOT NULL
      AND v_prospect.id = NULLIF(p_opened->>'prospect_id', '')::uuid
      AND v_entry.prospect_id IS NULL AND v_entry.school_id = v_prospect.school_id) THEN
    RAISE EXCEPTION 'This entry changed. Reload the page.';
  END IF;

  IF v_school IS NULL THEN
    v_school := v_entry.school_id;
  END IF;
  IF v_school IS NULL AND v_entry.prospect_id IS NOT NULL THEN
    IF v_prospect.id IS DISTINCT FROM v_entry.prospect_id THEN
      RAISE EXCEPTION 'This entry changed. Reload the page.';
    END IF;
    -- Same name ignoring case and spaces, as the waitlist form compares them.
    IF EXISTS (SELECT 1 FROM asp_schools
      WHERE lower(btrim(regexp_replace(name, '\s+', ' ', 'g')))
        = lower(btrim(regexp_replace(v_prospect.name, '\s+', ' ', 'g')))) THEN
      RAISE EXCEPTION 'A school named % already exists: pick it', btrim(v_prospect.name);
    END IF;
    INSERT INTO asp_schools(name, address, lat, lng, standard_dismissal_time, created_by, updated_by)
    VALUES (btrim(v_prospect.name), v_prospect.address, v_prospect.lat, v_prospect.lng,
      v_prospect.dismissal_time, auth.uid(), auth.uid())
    RETURNING id INTO v_school;
    UPDATE asp_school_prospects SET school_id = v_school, updated_by = auth.uid()
    WHERE id = v_prospect.id;
    UPDATE asp_waitlist SET school_id = v_school, prospect_id = NULL, school_name = NULL,
      updated_by = auth.uid()
    WHERE prospect_id = v_prospect.id AND id <> p_waitlist_id;
  END IF;
  IF v_school IS NULL THEN
    RAISE EXCEPTION 'Choose a school';
  END IF;
  UPDATE asp_schools SET status = 'active', updated_by = auth.uid()
  WHERE id = v_school AND status <> 'active';

  v_student := public.asp_add_child(
    p_student || jsonb_build_object('school_id', v_school), p_enrollment, p_guardians);
  UPDATE asp_waitlist SET status = 'enrolled', school_id = v_school, prospect_id = NULL,
    school_name = NULL, updated_by = auth.uid()
  WHERE id = p_waitlist_id;
  RETURN v_student;
END;
$$;

REVOKE ALL ON FUNCTION public.asp_enroll_from_waitlist(uuid, jsonb, jsonb, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asp_enroll_from_waitlist(uuid, jsonb, jsonb, jsonb, jsonb)
  TO authenticated, service_role;
