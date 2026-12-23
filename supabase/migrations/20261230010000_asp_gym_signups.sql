-- Enrolling a child adds their sign-up in the gym app, unless it is already there. One child has one
-- sign-up for each time they join: renewing, or changing days or school, isn't joining again.

-- The sign-ups made here, to tell them from the ones people typed. No foreign keys: a line is still
-- needed while its enrollment is being deleted.
CREATE TABLE public.asp_gym_signups (
  enrollment_id uuid PRIMARY KEY,
  student_id uuid NOT NULL,
  signup_id uuid NOT NULL,
  made_on date NOT NULL
);
ALTER TABLE public.asp_gym_signups ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner_read_gym_signups" ON public.asp_gym_signups FOR SELECT USING (public.is_owner());
REVOKE ALL ON TABLE public.asp_gym_signups FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.asp_gym_signups TO authenticated;
GRANT ALL ON TABLE public.asp_gym_signups TO service_role;

-- Whether a name in the gym app is this child's: the same, or the same last name with a shorter first
-- name (Sam and Samuel), unless that is another child here, such as a sibling.
CREATE FUNCTION public.asp_is_childs_name(p_student_id uuid, p_name text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH given AS (SELECT lower(regexp_replace(trim(p_name), '\s+', ' ', 'g')) AS name),
  child AS (
    SELECT lower(regexp_replace(trim(known.name), '\s+', ' ', 'g')) AS name
    FROM asp_students student LEFT JOIN members member ON member.id = student.member_id,
    LATERAL (VALUES (student.name), (member.name::text)) known(name)
    WHERE student.id = p_student_id AND known.name IS NOT NULL
  )
  SELECT EXISTS (SELECT 1 FROM given, child WHERE given.name = child.name) OR (
    EXISTS (SELECT 1 FROM given, child
      WHERE given.name LIKE '% %' AND child.name LIKE '% %'
        AND split_part(given.name, ' ', -1) = split_part(child.name, ' ', -1)
        AND length(split_part(given.name, ' ', 1)) >= 3 AND length(split_part(child.name, ' ', 1)) >= 3
        AND (starts_with(split_part(given.name, ' ', 1), split_part(child.name, ' ', 1))
          OR starts_with(split_part(child.name, ' ', 1), split_part(given.name, ' ', 1))))
    AND NOT EXISTS (SELECT 1 FROM given, asp_students other
      WHERE other.id <> p_student_id
        AND lower(regexp_replace(trim(other.name), '\s+', ' ', 'g')) = given.name));
$$;

-- An enrollment that is confirmed adds the sign-up; one that is taken back before its first day, or was a
-- mistake, takes it away again, unless someone has worked on it in the gym app since.
CREATE FUNCTION public.asp_enrollment_signup() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_today date := asp_today();
  v_left date;
  v_date date;
  v_name text;
  v_signup uuid := gen_random_uuid();
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('asp_gym_signups'));
  IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND NEW.status = 'cancelled' AND OLD.status = 'active') THEN
    IF NOT EXISTS (SELECT 1 FROM asp_enrollments other WHERE other.student_id = OLD.student_id
        AND other.id <> OLD.id AND other.status = 'active' AND other.end_date >= OLD.start_date) THEN
      WITH undone AS (
        DELETE FROM asp_gym_signups made WHERE enrollment_id = OLD.id
          AND (OLD.start_date > v_today OR made_on = v_today OR NEW.closed_reason = 'mistake')
        RETURNING signup_id
      )
      DELETE FROM signups signup USING undone
      WHERE signup.id = undone.signup_id AND signup.updated_at = signup.created_at;
    END IF;
    RETURN NULL;
  END IF;
  IF NEW.status <> 'active' OR (TG_OP = 'UPDATE' AND OLD.status = 'active') THEN RETURN NULL; END IF;

  -- Already in the program: another period next to this one. The summer is no break, unless they left;
  -- and a seat held for next year until the family answers is not a period yet.
  IF EXISTS (SELECT 1 FROM asp_enrollments other WHERE other.student_id = NEW.student_id
      AND other.id <> NEW.id AND other.status = 'active' AND other.start_date <= NEW.end_date + 100
      AND other.end_date >= NEW.start_date - CASE WHEN other.closed_reason IS NULL THEN 100 ELSE 7 END) THEN
    RETURN NULL;
  END IF;

  SELECT max(ended) INTO v_left FROM (
    SELECT max(other.end_date) AS ended FROM asp_enrollments other
    WHERE other.student_id = NEW.student_id AND other.id <> NEW.id AND other.status = 'active'
      AND other.end_date < NEW.start_date
    UNION ALL
    SELECT max(date) FROM cancellations
    WHERE undone_on IS NULL AND COALESCE(kind, 'left') IN ('left', 'asp_ended') AND date < NEW.start_date
      AND asp_is_childs_name(NEW.student_id, name::text)
  ) times;
  IF EXISTS (SELECT 1 FROM signups signup WHERE signup.membership::text = 'ASP'
      AND COALESCE(signup.membership_date, signup.created_at::date)
        > GREATEST(v_left, NEW.start_date - 365)
      AND COALESCE(signup.membership_date, signup.created_at::date) <= NEW.end_date
      AND asp_is_childs_name(NEW.student_id, signup.name::text)) THEN
    RETURN NULL;
  END IF;

  v_date := GREATEST(LEAST(v_today, NEW.start_date), v_left + 1);
  SELECT COALESCE(member.name::text, student.name) INTO v_name
  FROM asp_students student LEFT JOIN members member ON member.id = student.member_id
  WHERE student.id = NEW.student_id;
  -- First, so the sign-up is known to come from here.
  INSERT INTO asp_gym_signups(enrollment_id, student_id, signup_id, made_on)
  VALUES (NEW.id, NEW.student_id, v_signup, v_today)
  ON CONFLICT (enrollment_id) DO UPDATE SET signup_id = EXCLUDED.signup_id, made_on = EXCLUDED.made_on;
  INSERT INTO signups(id, name, membership, membership_date, month, notes)
  VALUES (v_signup, v_name, 'ASP', v_date, to_char(v_date, 'Mon'),
    'Added from the After School Program. First day ' || to_char(NEW.start_date, 'FMMon FMDD, YYYY') || '.');
  RETURN NULL;
END;
$$;
CREATE TRIGGER asp_enrollment_signup AFTER INSERT OR DELETE OR UPDATE OF status ON public.asp_enrollments
  FOR EACH ROW EXECUTE FUNCTION public.asp_enrollment_signup();

-- Someone types or imports a sign-up that was already added from here: theirs replaces it. One for
-- after the child left is another time they join.
CREATE FUNCTION public.asp_signup_typed() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM asp_gym_signups WHERE signup_id = NEW.id) THEN RETURN NULL; END IF;
  -- The gym's own work must never fail because of the pick-up section.
  BEGIN
    PERFORM pg_advisory_xact_lock(hashtext('asp_gym_signups'));
    WITH replaced AS (
      DELETE FROM signups signup USING asp_gym_signups made, asp_enrollments enrollment
      WHERE signup.id = made.signup_id AND enrollment.id = made.enrollment_id
        AND enrollment.end_date >= COALESCE(NEW.membership_date, asp_today())
        AND signup.membership_date - 180 <= COALESCE(NEW.membership_date, asp_today())
        AND asp_is_childs_name(made.student_id, NEW.name::text)
      RETURNING signup.id
    )
    DELETE FROM asp_gym_signups WHERE signup_id IN (SELECT id FROM replaced);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'asp_signup_typed failed: %', SQLERRM;
  END;
  RETURN NULL;
END;
$$;
CREATE TRIGGER asp_signup_typed AFTER INSERT ON public.signups
  FOR EACH ROW WHEN (NEW.membership::text = 'ASP') EXECUTE FUNCTION public.asp_signup_typed();

-- The dashboard says so for a week: the first payment date is only known at the gym.
DO $patch$
DECLARE
  v_old text := '  SELECT ''signed_up'', NULL::uuid';
  v_body text := pg_get_functiondef('public.asp_gym_notices'::regproc);
BEGIN
  IF position(v_old IN v_body) = 0 THEN RAISE EXCEPTION 'asp_gym_notices has changed'; END IF;
  EXECUTE replace(v_body, v_old, $new$  SELECT 'signup_added', student.id, student.name, made.made_on
  FROM asp_gym_signups made JOIN asp_students student ON student.id = made.student_id
  JOIN signups signup ON signup.id = made.signup_id
  WHERE made.made_on > v_today - 7 AND signup.first_payment_date IS NULL
  UNION ALL
$new$ || v_old);
END;
$patch$;

REVOKE ALL ON FUNCTION public.asp_is_childs_name(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_enrollment_signup() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_signup_typed() FROM PUBLIC, anon, authenticated;
