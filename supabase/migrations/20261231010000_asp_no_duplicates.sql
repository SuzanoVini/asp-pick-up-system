-- The same child, parent, school, van, person or rule can't be saved twice, whichever screen, import
-- or automation it comes from. The app words the refusals (app/asp/_lib/supabase/errors.ts).

-- Names are the same whatever their capitals and spaces.
CREATE FUNCTION public.asp_name_key(p_name text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'pg_catalog'
    AS $$ SELECT lower(btrim(regexp_replace(p_name, '\s+', ' ', 'g'))) $$;

-- Spelled out in the indexes: whoever saves a row must be allowed to run what its index calls.
CREATE UNIQUE INDEX asp_guardians_once
  ON public.asp_guardians (student_id, lower(btrim(regexp_replace(name, '\s+', ' ', 'g'))));
CREATE UNIQUE INDEX asp_schools_once
  ON public.asp_schools (lower(btrim(regexp_replace(name, '\s+', ' ', 'g'))));
CREATE UNIQUE INDEX asp_school_prospects_once
  ON public.asp_school_prospects (lower(btrim(regexp_replace(name, '\s+', ' ', 'g'))))
  WHERE school_id IS NULL;
-- One that is no longer used can share its name with the one that took its place.
CREATE UNIQUE INDEX asp_vehicles_once
  ON public.asp_vehicles (lower(btrim(regexp_replace(name, '\s+', ' ', 'g')))) WHERE is_active;
CREATE UNIQUE INDEX asp_vehicles_plate_once
  ON public.asp_vehicles (upper(regexp_replace(license_plate, '[^A-Za-z0-9]', '', 'g')))
  WHERE license_plate ~ '[A-Za-z0-9]';
CREATE UNIQUE INDEX asp_staff_once
  ON public.asp_staff (lower(btrim(regexp_replace(name, '\s+', ' ', 'g')))) WHERE is_active;
CREATE UNIQUE INDEX asp_students_member_once ON public.asp_students (member_id) WHERE member_id IS NOT NULL;
CREATE UNIQUE INDEX asp_calendar_rules_once ON public.asp_calendar_rules (rule_type, target_type,
  target_student_id, target_school_id, start_date, end_date, days_of_week, switch_from_to, start_week,
  early_dismissal_time) NULLS NOT DISTINCT WHERE is_active;

-- Two children can share a name, but only when their birth dates tell them apart.
CREATE FUNCTION public.asp_student_once() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_other asp_students%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('asp_student_once'));
  SELECT * INTO v_other FROM asp_students other
  WHERE other.id <> NEW.id AND asp_name_key(other.name) = asp_name_key(NEW.name)
    AND (other.date_of_birth = NEW.date_of_birth OR other.date_of_birth IS NULL
      OR NEW.date_of_birth IS NULL)
  LIMIT 1;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF v_other.date_of_birth = NEW.date_of_birth THEN
    RAISE EXCEPTION '% is already here, with the same birth date', v_other.name;
  ELSIF v_other.date_of_birth IS NULL THEN
    RAISE EXCEPTION '% is already here without a birth date. Add it on their page first, to tell whether this is the same child', v_other.name;
  END IF;
  RAISE EXCEPTION '% is already here. Enter the birth date, to tell whether this is the same child', v_other.name;
END;
$$;
CREATE TRIGGER asp_student_once_new BEFORE INSERT ON public.asp_students
  FOR EACH ROW EXECUTE FUNCTION public.asp_student_once();
CREATE TRIGGER asp_student_once_edited BEFORE UPDATE ON public.asp_students
  FOR EACH ROW WHEN ((NEW.name, NEW.date_of_birth) IS DISTINCT FROM (OLD.name, OLD.date_of_birth))
  EXECUTE FUNCTION public.asp_student_once();

-- A child waits once for each school year.
CREATE FUNCTION public.asp_waitlist_once() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('asp_waitlist_once'));
  IF EXISTS (SELECT 1 FROM asp_waitlist other
    WHERE other.id <> NEW.id AND other.status IN ('waiting', 'offered')
      AND other.school_year_id = NEW.school_year_id
      AND asp_name_key(other.child_name) = asp_name_key(NEW.child_name)
      AND (other.date_of_birth = NEW.date_of_birth OR other.date_of_birth IS NULL
        OR NEW.date_of_birth IS NULL)) THEN
    RAISE EXCEPTION '% is already on the waitlist for that school year', btrim(NEW.child_name);
  END IF;
  RETURN NEW;
END;
$$;
-- After asp_waitlist_known_child, which fills in the year.
CREATE TRIGGER asp_waitlist_once_new BEFORE INSERT ON public.asp_waitlist
  FOR EACH ROW WHEN (NEW.status IN ('waiting', 'offered')) EXECUTE FUNCTION public.asp_waitlist_once();
CREATE TRIGGER asp_waitlist_once_edited BEFORE UPDATE ON public.asp_waitlist
  FOR EACH ROW WHEN (NEW.status IN ('waiting', 'offered') AND (OLD.status NOT IN ('waiting', 'offered')
    OR (NEW.child_name, NEW.date_of_birth, NEW.school_year_id)
      IS DISTINCT FROM (OLD.child_name, OLD.date_of_birth, OLD.school_year_id)))
  EXECUTE FUNCTION public.asp_waitlist_once();

-- A school added by hand is the one families were already waiting for: they move to it.
CREATE FUNCTION public.asp_school_awaited() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_prospect uuid;
BEGIN
  UPDATE asp_school_prospects SET school_id = NEW.id, updated_by = auth.uid()
  WHERE school_id IS NULL AND asp_name_key(name) = asp_name_key(NEW.name)
  RETURNING id INTO v_prospect;
  UPDATE asp_waitlist SET school_id = NEW.id, prospect_id = NULL, school_name = NULL,
    updated_by = auth.uid()
  WHERE prospect_id = v_prospect;
  RETURN NULL;
END;
$$;
CREATE TRIGGER asp_school_awaited AFTER INSERT OR UPDATE OF name ON public.asp_schools
  FOR EACH ROW EXECUTE FUNCTION public.asp_school_awaited();

CREATE OR REPLACE FUNCTION pg_temp.patch(p_function regproc, p_old text, p_new text) RETURNS void
    LANGUAGE plpgsql AS $$
DECLARE
  v_body text := pg_get_functiondef(p_function);
BEGIN
  IF position(p_old IN v_body) = 0 THEN RAISE EXCEPTION '% has no "%"', p_function, p_old; END IF;
  EXECUTE replace(v_body, p_old, p_new);
END;
$$;
-- A child who comes back is found however the name was spaced.
SELECT pg_temp.patch('public.asp_add_child',
  'name_normalized = lower(trim(both from v_new.name))', 'asp_name_key(name) = asp_name_key(v_new.name)');
SELECT pg_temp.patch('public.asp_add_child',
  'lower(trim(known.name)) = lower(trim(row.name))', 'asp_name_key(known.name) = asp_name_key(row.name)');
SELECT pg_temp.patch('public.asp_waitlist_known_child',
  'name_normalized = lower(trim(both from NEW.child_name))',
  'asp_name_key(name) = asp_name_key(NEW.child_name)');
-- Marking the same absence again changes nothing.
SELECT pg_temp.patch('public.asp_mark_absent',
  'student.id = ANY(p_student_ids);', 'student.id = ANY(p_student_ids) ON CONFLICT DO NOTHING;');
-- The gym refuses the same sign-up twice, so the one added here makes way before theirs is saved.
SELECT pg_temp.patch('public.asp_enrollment_signup',
  '''FMMon FMDD, YYYY'') || ''.'');', '''FMMon FMDD, YYYY'') || ''.'') ON CONFLICT DO NOTHING;');
SELECT pg_temp.patch('public.asp_signup_typed', 'RETURN NULL', 'RETURN NEW');
DROP TRIGGER asp_signup_typed ON public.signups;
CREATE TRIGGER asp_signup_typed BEFORE INSERT ON public.signups
  FOR EACH ROW WHEN (NEW.membership::text = 'ASP') EXECUTE FUNCTION public.asp_signup_typed();

-- A nickname can't be refused, since twins can look the same (Sam and Samantha), so the dashboard asks.
SELECT pg_temp.patch('public.asp_gym_notices', '  SELECT ''signup_added'', student.id',
$new$  SELECT 'same_child', one.id, one.name || ' and ' || two.name, NULL::date
  FROM asp_students one JOIN asp_students two ON one.id < two.id
    AND one.date_of_birth = two.date_of_birth
    AND split_part(asp_name_key(one.name), ' ', -1) = split_part(asp_name_key(two.name), ' ', -1)
    AND (starts_with(split_part(asp_name_key(one.name), ' ', 1), split_part(asp_name_key(two.name), ' ', 1))
      OR starts_with(split_part(asp_name_key(two.name), ' ', 1), split_part(asp_name_key(one.name), ' ', 1)))
  WHERE one.member_id IS NULL OR two.member_id IS NULL
  UNION ALL
  SELECT 'signup_added', student.id$new$);

REVOKE ALL ON FUNCTION public.asp_name_key(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_student_once() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_waitlist_once() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_school_awaited() FROM PUBLIC, anon, authenticated;
