-- Waitlist details: a school from the list (school_name stays for one not in it yet), offer
-- deadlines and notes, and enrolling straight from the waitlist in one transaction.

ALTER TABLE public.asp_waitlist
  ADD COLUMN IF NOT EXISTS school_id uuid REFERENCES public.asp_schools(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS offered_on date,
  ADD COLUMN IF NOT EXISTS reply_by date,
  ADD COLUMN IF NOT EXISTS notes text;

-- Creates the child (with their schedule and parents) from a waiting or offered entry and marks
-- the entry enrolled. A school the owner picks wins; otherwise the entry's typed school is found
-- by name (and switched back on if it was off) or added.
CREATE OR REPLACE FUNCTION public.asp_enroll_from_waitlist(
  p_waitlist_id uuid, p_student jsonb, p_enrollment jsonb, p_guardians jsonb
) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_entry asp_waitlist%ROWTYPE;
  v_school uuid := NULLIF(p_student->>'school_id', '')::uuid;
  v_name text;
  v_student uuid;
BEGIN
  PERFORM public.asp_require_rpc_role();
  SELECT * INTO v_entry FROM asp_waitlist WHERE id = p_waitlist_id FOR UPDATE;
  IF NOT FOUND OR v_entry.status NOT IN ('waiting', 'offered') THEN
    RAISE EXCEPTION 'This entry is no longer waiting';
  END IF;

  IF v_school IS NULL AND NULLIF(btrim(v_entry.school_name), '') IS NOT NULL THEN
    v_name := btrim(v_entry.school_name);
    -- Two enrollments typing the same new school at once must not add it twice.
    PERFORM pg_advisory_xact_lock(hashtext('asp_school:' || lower(v_name)));
    SELECT id INTO v_school FROM asp_schools
    WHERE lower(btrim(name)) = lower(v_name) ORDER BY status, created_at LIMIT 1;
    IF v_school IS NULL THEN
      INSERT INTO asp_schools(name, created_by, updated_by)
      VALUES (v_name, auth.uid(), auth.uid()) RETURNING id INTO v_school;
    ELSE
      UPDATE asp_schools SET status = 'active', updated_by = auth.uid()
      WHERE id = v_school AND status <> 'active';
    END IF;
  END IF;
  IF v_school IS NULL THEN
    RAISE EXCEPTION 'Choose a school';
  END IF;

  v_student := public.asp_add_child(
    p_student || jsonb_build_object('school_id', v_school), p_enrollment, p_guardians);
  UPDATE asp_waitlist SET status = 'enrolled', school_id = v_school, school_name = NULL,
    updated_by = auth.uid()
  WHERE id = p_waitlist_id;
  RETURN v_student;
END;
$$;

REVOKE ALL ON FUNCTION public.asp_enroll_from_waitlist(uuid, jsonb, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asp_enroll_from_waitlist(uuid, jsonb, jsonb, jsonb)
  TO authenticated, service_role;
