-- School years. An enrollment is now the one record of how a child attends in a period: school,
-- days, own times, address. Next year is another enrollment, so September can be planned while
-- today's routes keep reading today's. Every reader asks for the child as on a date.

CREATE TABLE public.asp_school_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  dates_confirmed boolean NOT NULL DEFAULT false,
  renewals_opened_on date,   -- null: not started
  reply_by date,
  base_week date,            -- a day in the week September starts from; null: chosen automatically
  class_start time,          -- null: the general setting
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id),
  CONSTRAINT asp_school_years_in_order CHECK (ends_on > starts_on),
  CONSTRAINT asp_school_years_no_overlap EXCLUDE USING gist (daterange(starts_on, ends_on, '[]') WITH &&)
);

-- A school's times can change from one year to the next.
CREATE TABLE public.asp_school_year_schools (
  school_year_id uuid NOT NULL REFERENCES public.asp_school_years(id) ON DELETE CASCADE,
  school_id uuid NOT NULL REFERENCES public.asp_schools(id) ON DELETE CASCADE,
  standard_dismissal_time time,
  early_dismissal_time time,
  weekday_dismissal_times jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(weekday_dismissal_times) = 'object'),
  confirmed_on date,
  service text NOT NULL DEFAULT 'automatic' CHECK (service IN ('automatic', 'keep', 'stop')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_year_id, school_id)
);

ALTER TABLE public.asp_school_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asp_school_year_schools ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner_full_school_years" ON public.asp_school_years USING (public.is_owner());
CREATE POLICY "owner_full_school_year_schools" ON public.asp_school_year_schools USING (public.is_owner());
GRANT ALL ON TABLE public.asp_school_years, public.asp_school_year_schools TO authenticated, service_role;
CREATE TRIGGER set_asp_school_years_updated_at BEFORE UPDATE ON public.asp_school_years
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER set_asp_school_year_schools_updated_at BEFORE UPDATE ON public.asp_school_year_schools
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- This year from the program's dates (September to June when there are none), then the next one with
-- the same dates, still to confirm, and one for any older enrollment.
WITH saved AS (
  SELECT (SELECT NULLIF(value #>> '{}', '')::date FROM public.asp_settings WHERE key = 'program_start') AS starts,
    (SELECT NULLIF(value #>> '{}', '')::date FROM public.asp_settings WHERE key = 'program_end') AS ends,
    extract(year FROM public.asp_today() + interval '4 months')::int - 1 AS autumn
), this_year AS (
  SELECT COALESCE(starts, make_date(autumn, 9, 1)) AS starts,
    CASE WHEN ends > COALESCE(starts, make_date(autumn, 9, 1)) THEN ends
      ELSE make_date(extract(year FROM COALESCE(starts, make_date(autumn, 9, 1)))::int + 1, 6, 30) END AS ends,
    starts IS NOT NULL AND ends IS NOT NULL AS confirmed
  FROM saved
)
INSERT INTO public.asp_school_years(starts_on, ends_on, dates_confirmed)
SELECT starts, ends, confirmed FROM this_year
UNION ALL
SELECT make_date(extract(year FROM ends)::int, 9, 1), make_date(extract(year FROM ends)::int + 1, 6, 30), false
FROM this_year;
INSERT INTO public.asp_school_years(starts_on, ends_on, dates_confirmed)
SELECT make_date(autumn, 9, 1), make_date(autumn + 1, 6, 30), true
FROM (SELECT DISTINCT extract(year FROM start_date + interval '4 months')::int - 1 AS autumn
  FROM public.asp_enrollments) old
WHERE NOT EXISTS (SELECT 1 FROM public.asp_school_years
  WHERE daterange(starts_on, ends_on, '[]') && daterange(make_date(autumn, 9, 1), make_date(autumn + 1, 6, 30), '[]'));

-- The year being worked in: today's, or in the summer the one about to start.
CREATE FUNCTION public.asp_current_year() RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT id FROM asp_school_years WHERE ends_on >= asp_today() ORDER BY starts_on LIMIT 1;
$$;

CREATE FUNCTION public.asp_require_open_year(p_year_id uuid) RETURNS void
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM asp_school_years WHERE id = p_year_id AND ends_on >= asp_today()) THEN
    RAISE EXCEPTION 'That school year is over, so it can only be read';
  END IF;
END;
$$;

INSERT INTO public.asp_school_year_schools(school_year_id, school_id, standard_dismissal_time,
  early_dismissal_time, weekday_dismissal_times, confirmed_on)
SELECT public.asp_current_year(), id, standard_dismissal_time, early_dismissal_time,
  weekday_dismissal_times, public.asp_today()
FROM public.asp_schools WHERE public.asp_current_year() IS NOT NULL;

-- Times typed on the school itself are the current year's.
CREATE FUNCTION public.asp_school_times_this_year() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  INSERT INTO asp_school_year_schools(school_year_id, school_id, standard_dismissal_time,
    early_dismissal_time, weekday_dismissal_times, confirmed_on)
  SELECT id, NEW.id, NEW.standard_dismissal_time, NEW.early_dismissal_time,
    NEW.weekday_dismissal_times, asp_today()
  FROM asp_school_years WHERE id = asp_current_year()
  ON CONFLICT (school_year_id, school_id) DO UPDATE SET
    standard_dismissal_time = EXCLUDED.standard_dismissal_time,
    early_dismissal_time = EXCLUDED.early_dismissal_time,
    weekday_dismissal_times = EXCLUDED.weekday_dismissal_times,
    confirmed_on = EXCLUDED.confirmed_on;
  RETURN NULL;
END;
$$;
CREATE TRIGGER asp_school_times_this_year
  AFTER INSERT OR UPDATE OF standard_dismissal_time, early_dismissal_time, weekday_dismissal_times
  ON public.asp_schools FOR EACH ROW EXECUTE FUNCTION public.asp_school_times_this_year();

ALTER TABLE public.asp_enrollments
  ADD COLUMN school_year_id uuid REFERENCES public.asp_school_years(id),
  ADD COLUMN school_id uuid REFERENCES public.asp_schools(id),
  ADD COLUMN dismissal_time time,
  ADD COLUMN early_dismissal_time time,
  ADD COLUMN home_address text,
  ADD COLUMN uses_home_drop_off boolean NOT NULL DEFAULT false,
  ADD COLUMN first_pickup_date date,
  ADD COLUMN renewed_from uuid REFERENCES public.asp_enrollments(id) ON DELETE SET NULL,
  ADD COLUMN asked_on date,
  ADD COLUMN reply_by date,
  ADD COLUMN answered_on date,
  ADD COLUMN paperwork_done_on date,
  ADD COLUMN closed_reason text CHECK (closed_reason IN ('not_returning', 'no_reply', 'left', 'mistake'));

-- One period per year. Summer days on either side can go: nobody is picked up then. An enrollment
-- with days in two school years, or only in a summer, has to be split by hand first.
DO $$
DECLARE
  v_count integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.asp_enrollments enrollment
  WHERE 1 <> (SELECT count(*) FROM public.asp_school_years
    WHERE daterange(starts_on, ends_on, '[]') && daterange(enrollment.start_date,
      GREATEST(enrollment.start_date, COALESCE(enrollment.end_date,
        (SELECT ends_on FROM public.asp_school_years WHERE id = public.asp_current_year()))), '[]'));
  IF v_count > 0 THEN
    RAISE EXCEPTION '% enrollment(s) cover two school years or none: split them first', v_count;
  END IF;
END;
$$;
UPDATE public.asp_enrollments enrollment SET
  school_year_id = year.id,
  start_date = GREATEST(enrollment.start_date, year.starts_on),
  end_date = LEAST(COALESCE(enrollment.end_date, year.ends_on), year.ends_on),
  school_id = student.school_id, dismissal_time = student.dismissal_time,
  early_dismissal_time = student.early_dismissal_time, home_address = student.home_address,
  uses_home_drop_off = student.uses_home_drop_off, first_pickup_date = student.first_pickup_date,
  answered_on = CASE WHEN enrollment.status = 'active' THEN enrollment.created_at::date END,
  paperwork_done_on = CASE WHEN enrollment.status = 'active' THEN enrollment.created_at::date END
FROM public.asp_students student, public.asp_school_years year
WHERE student.id = enrollment.student_id AND year.id = (
  SELECT id FROM public.asp_school_years candidate
  WHERE daterange(candidate.starts_on, candidate.ends_on, '[]')
    && daterange(enrollment.start_date, enrollment.end_date, '[]')
  ORDER BY (candidate.id = public.asp_current_year()) DESC, candidate.starts_on LIMIT 1);
UPDATE public.asp_gym_ends ends SET own_end = COALESCE(ends.own_end, year.ends_on),
  written_end = COALESCE(ends.written_end, year.ends_on)
FROM public.asp_enrollments enrollment JOIN public.asp_school_years year ON year.id = enrollment.school_year_id
WHERE enrollment.id = ends.enrollment_id AND (ends.own_end IS NULL OR ends.written_end IS NULL);
ALTER TABLE public.asp_enrollments
  ALTER COLUMN school_year_id SET NOT NULL,
  ALTER COLUMN school_id SET NOT NULL,
  ALTER COLUMN end_date SET NOT NULL,
  -- A held seat counts too: a child has one answer for each day.
  DROP CONSTRAINT no_overlapping_active_enrollments,
  ADD CONSTRAINT asp_enrollments_no_overlap EXCLUDE USING gist
    (student_id WITH =, daterange(start_date, end_date, '[]') WITH &&) WHERE (status <> 'cancelled');
CREATE INDEX asp_enrollments_year_idx ON public.asp_enrollments (school_year_id);

-- Finds the year from the dates, and fills in what was left blank: the end of the year, and how the
-- child already attends.
CREATE FUNCTION public.asp_enrollment_in_year() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_year asp_school_years%ROWTYPE;
BEGIN
  SELECT * INTO v_year FROM asp_school_years WHERE NEW.start_date BETWEEN starts_on AND ends_on;
  IF NOT FOUND THEN
    RAISE EXCEPTION '% is not in a school year', to_char(NEW.start_date, 'FMMonth FMDD, YYYY');
  END IF;
  NEW.school_year_id := v_year.id;
  NEW.end_date := COALESCE(NEW.end_date, v_year.ends_on);
  IF NEW.end_date > v_year.ends_on THEN
    RAISE EXCEPTION 'That school year ends on %', to_char(v_year.ends_on, 'FMMonth FMDD, YYYY');
  END IF;
  IF NEW.end_date < NEW.start_date THEN
    RAISE EXCEPTION 'The last day is before the first';
  END IF;
  IF NEW.school_id IS NULL THEN
    -- Another period of that year knows better than the child's own row, which shows this year's.
    SELECT school_id, dismissal_time, early_dismissal_time, home_address, uses_home_drop_off
    INTO NEW.school_id, NEW.dismissal_time, NEW.early_dismissal_time, NEW.home_address,
      NEW.uses_home_drop_off
    FROM asp_enrollments WHERE student_id = NEW.student_id AND school_year_id = v_year.id
      AND status <> 'cancelled' AND id <> NEW.id ORDER BY start_date DESC LIMIT 1;
    IF NOT FOUND THEN
      SELECT school_id, dismissal_time, early_dismissal_time, home_address, uses_home_drop_off
      INTO NEW.school_id, NEW.dismissal_time, NEW.early_dismissal_time, NEW.home_address,
      NEW.uses_home_drop_off
      FROM asp_students WHERE id = NEW.student_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER asp_enrollment_in_year BEFORE INSERT OR UPDATE ON public.asp_enrollments
  FOR EACH ROW EXECUTE FUNCTION public.asp_enrollment_in_year();

-- Every child who is on the lists on a date, with the enrollment that says how they attend: the one
-- running that day, else the next one that year. After the last one ends a child is on no list.
CREATE FUNCTION public.asp_children_on(p_date date) RETURNS SETOF public.asp_enrollments
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT DISTINCT ON (enrollment.student_id) enrollment.*
  FROM asp_enrollments enrollment JOIN asp_school_years year ON year.id = enrollment.school_year_id
  WHERE p_date BETWEEN year.starts_on AND year.ends_on
    AND enrollment.status = 'active' AND enrollment.end_date >= p_date
  ORDER BY enrollment.student_id, enrollment.start_date;
$$;

-- Current: an enrollment this year that hasn't ended. Pending (shown as "Next year"): only a later
-- one, or last year's while nobody has been asked about the next. Former: neither. The child's own
-- row keeps a copy of how they attend now, for the lists that show one line per child.
CREATE OR REPLACE FUNCTION public.asp_refresh_student_status(p_student_id uuid DEFAULT NULL) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_today date := asp_today();
  -- The last day of a year that is over, while the year after it hasn't been started.
  v_unasked date := (SELECT over.ends_on FROM asp_school_years over WHERE over.ends_on < v_today
    AND NOT EXISTS (SELECT 1 FROM asp_school_years later
      WHERE later.starts_on > over.ends_on AND later.renewals_opened_on IS NOT NULL)
    ORDER BY over.ends_on DESC LIMIT 1);
BEGIN
  WITH theirs AS (
    SELECT enrollment.*, year.starts_on FROM asp_enrollments enrollment
    JOIN asp_school_years year ON year.id = enrollment.school_year_id
    WHERE p_student_id IS NULL OR enrollment.student_id = p_student_id
  ), standing AS (
    SELECT student_id, CASE
      WHEN bool_or(status <> 'cancelled' AND end_date >= v_today AND starts_on <= v_today) THEN 'active'
      WHEN bool_or(status <> 'cancelled' AND (end_date >= v_today OR end_date = v_unasked)) THEN 'pending'
      ELSE 'former' END AS status
    FROM theirs GROUP BY student_id
  ), main AS (
    SELECT DISTINCT ON (student_id) * FROM theirs WHERE status <> 'cancelled'
    ORDER BY student_id, (end_date >= v_today) DESC,
      CASE WHEN end_date >= v_today THEN start_date END, end_date DESC
  ), wanted AS (
    SELECT student.id, standing.status, COALESCE(main.school_id, student.school_id) AS school_id,
      CASE WHEN main.id IS NULL THEN student.dismissal_time ELSE main.dismissal_time END AS dismissal_time,
      CASE WHEN main.id IS NULL THEN student.early_dismissal_time ELSE main.early_dismissal_time END
        AS early_dismissal_time,
      CASE WHEN main.id IS NULL THEN student.home_address ELSE main.home_address END AS home_address,
      COALESCE(main.uses_home_drop_off, student.uses_home_drop_off) AS uses_home_drop_off,
      CASE WHEN main.id IS NULL THEN student.first_pickup_date ELSE main.first_pickup_date END
        AS first_pickup_date
    FROM standing JOIN asp_students student ON student.id = standing.student_id
    LEFT JOIN main ON main.student_id = student.id
  )
  UPDATE asp_students student SET (status, school_id, dismissal_time, early_dismissal_time,
    home_address, uses_home_drop_off, first_pickup_date) = (wanted.status, wanted.school_id,
    wanted.dismissal_time, wanted.early_dismissal_time, wanted.home_address,
    wanted.uses_home_drop_off, wanted.first_pickup_date)
  FROM wanted
  WHERE wanted.id = student.id AND (student.status, student.school_id, student.dismissal_time,
      student.early_dismissal_time, student.home_address, student.uses_home_drop_off,
      student.first_pickup_date) IS DISTINCT FROM (wanted.status, wanted.school_id,
      wanted.dismissal_time, wanted.early_dismissal_time, wanted.home_address,
      wanted.uses_home_drop_off, wanted.first_pickup_date);
END;
$$;
DROP TRIGGER asp_enrollment_changed ON public.asp_enrollments;
CREATE TRIGGER asp_enrollment_changed AFTER INSERT OR DELETE OR UPDATE ON public.asp_enrollments
  FOR EACH ROW EXECUTE FUNCTION public.asp_enrollment_changed();

-- For the screens: a new day can change who is current without anything being saved.
CREATE FUNCTION public.asp_refresh_statuses() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM asp_require_rpc_role();
  PERFORM asp_refresh_student_status();
END;
$$;

-- Replaces a piece of a function defined in an earlier migration, and fails if it isn't there.
CREATE FUNCTION pg_temp.patch(p_function regproc, p_old text, p_new text) RETURNS void
    LANGUAGE plpgsql AS $$
DECLARE
  v_body text := pg_get_functiondef(p_function);
BEGIN
  IF position(p_old IN v_body) = 0 THEN RAISE EXCEPTION '% has no "%"', p_function, p_old; END IF;
  EXECUTE replace(v_body, p_old, p_new);
END;
$$;
-- A day's sheet lists the children of that date, each at the school they go to on it.
SELECT pg_temp.patch('public.asp_sync_draft_route_plan_from_attendance',
  'JOIN asp_students student ON student.id = attendance.student_id AND student.status = ''active''',
  'JOIN asp_students student ON student.id = attendance.student_id
  JOIN asp_children_on(p_date) enrollment ON enrollment.student_id = student.id');
SELECT pg_temp.patch('public.asp_sync_draft_route_plan_from_attendance',
  'v_plan.id, student.id, student.school_id,', 'v_plan.id, student.id, enrollment.school_id,');
SELECT pg_temp.patch('public.asp_sync_draft_route_plan_from_attendance',
  'school.id = student.school_id', 'school.id = enrollment.school_id');

-- Adds a child with their first enrollment and parents. The same name and birth date is the same
-- child coming back: they keep their record and history, and get a new enrollment.
CREATE OR REPLACE FUNCTION public.asp_add_child(p_student jsonb, p_enrollment jsonb, p_guardians jsonb)
  RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_new asp_students%ROWTYPE := jsonb_populate_record(NULL::asp_students, p_student);
  v_student_id uuid;
  v_returning boolean;
BEGIN
  PERFORM public.asp_require_rpc_role();
  SELECT id INTO v_student_id FROM asp_students
  WHERE name_normalized = lower(trim(both from v_new.name)) AND date_of_birth = v_new.date_of_birth
  ORDER BY created_at LIMIT 1;
  v_returning := FOUND;
  IF v_returning THEN
    UPDATE asp_students SET comments_pickup = COALESCE(v_new.comments_pickup, comments_pickup),
      updated_by = auth.uid() WHERE id = v_student_id;
  ELSE
    INSERT INTO asp_students(name, school_id, date_of_birth, comments_pickup, comments_dropoff,
      status, created_by, updated_by)
    VALUES (v_new.name, v_new.school_id, v_new.date_of_birth, v_new.comments_pickup,
      v_new.comments_dropoff, 'active', auth.uid(), auth.uid())
    RETURNING id INTO v_student_id;
  END IF;

  INSERT INTO asp_enrollments(student_id, start_date, end_date, contract_days, drop_off_days, status,
    notes, school_id, dismissal_time, early_dismissal_time, home_address, uses_home_drop_off,
    first_pickup_date, answered_on, created_by, updated_by)
  SELECT v_student_id, row.start_date, row.end_date, row.contract_days,
    COALESCE(row.drop_off_days, '{}'), 'active', row.notes, v_new.school_id, v_new.dismissal_time,
    v_new.early_dismissal_time, v_new.home_address, COALESCE(v_new.uses_home_drop_off, false),
    v_new.first_pickup_date, asp_today(), auth.uid(), auth.uid()
  FROM jsonb_populate_record(NULL::asp_enrollments, p_enrollment) row;

  INSERT INTO asp_guardians(student_id, name, phone, email, is_primary, created_by, updated_by)
  SELECT v_student_id, row.name, row.phone, row.email, ordinality = 1 AND NOT v_returning, auth.uid(), auth.uid()
  FROM jsonb_array_elements(COALESCE(p_guardians, '[]')) WITH ORDINALITY AS item(value, ordinality),
    jsonb_populate_record(NULL::asp_guardians, item.value) row
  WHERE NULLIF(trim(row.name), '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM asp_guardians known
    WHERE known.student_id = v_student_id AND lower(trim(known.name)) = lower(trim(row.name)));

  PERFORM public.asp_write_rpc_audit('student', v_student_id,
    CASE WHEN v_returning THEN 'update' ELSE 'create' END,
    jsonb_build_object('student', p_student, 'enrollment', p_enrollment));
  RETURN v_student_id;
END;
$$;

-- Saves a child's details. Who they are is shared by every year; how they attend belongs to the
-- year chosen, and to the next one too when asked.
CREATE FUNCTION public.asp_update_child(
  p_student_id uuid, p_year_id uuid, p_student jsonb, p_also_next boolean DEFAULT false
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_new asp_students%ROWTYPE;
  v_enrollments uuid[];
BEGIN
  PERFORM asp_require_rpc_role();
  PERFORM asp_require_open_year(p_year_id);
  SELECT * INTO v_new FROM asp_students WHERE id = p_student_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That child no longer exists'; END IF;

  -- The year's enrollment running now, else the next, else its last; and the year after's.
  SELECT array_agg(id) INTO v_enrollments FROM (
    SELECT DISTINCT ON (school_year_id) enrollment.id
    FROM asp_enrollments enrollment JOIN asp_school_years year ON year.id = enrollment.school_year_id
    WHERE enrollment.student_id = p_student_id AND enrollment.status <> 'cancelled'
      AND (year.id = p_year_id OR (p_also_next
        AND year.starts_on = (SELECT min(later.starts_on) FROM asp_school_years later
          WHERE later.starts_on > (SELECT ends_on FROM asp_school_years WHERE id = p_year_id))))
    ORDER BY school_year_id, (enrollment.end_date >= asp_today()) DESC,
      CASE WHEN enrollment.end_date >= asp_today() THEN enrollment.start_date END, enrollment.end_date DESC
  ) chosen;
  IF v_enrollments IS NOT NULL THEN
    UPDATE asp_enrollments enrollment SET (school_id, dismissal_time, early_dismissal_time, home_address,
      uses_home_drop_off, first_pickup_date, updated_by) = (
        SELECT row.school_id, row.dismissal_time, row.early_dismissal_time, row.home_address,
          row.uses_home_drop_off,
          -- The first pickup day of one year means nothing in another.
          CASE WHEN enrollment.school_year_id = p_year_id THEN row.first_pickup_date
            ELSE enrollment.first_pickup_date END, auth.uid()
        FROM jsonb_populate_record(enrollment, p_student - 'id' - 'status') row)
    WHERE id = ANY(v_enrollments);
    -- That may have refreshed the child's own copy.
    SELECT * INTO v_new FROM asp_students WHERE id = p_student_id;
    p_student := p_student - ARRAY['school_id', 'dismissal_time', 'early_dismissal_time',
      'home_address', 'uses_home_drop_off', 'first_pickup_date'];
  END IF;
  v_new := jsonb_populate_record(v_new, p_student - 'id' - 'status');
  UPDATE asp_students SET name = v_new.name, date_of_birth = v_new.date_of_birth,
    member_id = v_new.member_id, comments_pickup = v_new.comments_pickup,
    comments_dropoff = v_new.comments_dropoff, school_id = v_new.school_id,
    dismissal_time = v_new.dismissal_time, early_dismissal_time = v_new.early_dismissal_time,
    home_address = v_new.home_address, uses_home_drop_off = v_new.uses_home_drop_off,
    first_pickup_date = v_new.first_pickup_date, updated_by = auth.uid()
  WHERE id = p_student_id;
  PERFORM asp_write_rpc_audit('student', p_student_id, 'update', p_student);
END;
$$;

-- A new school, week or last day from a date on: this period ends the day before and the next one
-- starts, so the days already gone keep how they were.
CREATE FUNCTION public.asp_change_enrollment(p_id uuid, p_from date, p_changes jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_old asp_enrollments%ROWTYPE;
  v_new asp_enrollments%ROWTYPE;
BEGIN
  PERFORM asp_require_rpc_role();
  SELECT * INTO v_old FROM asp_enrollments WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That enrollment no longer exists'; END IF;
  PERFORM asp_require_open_year(v_old.school_year_id);
  v_new := jsonb_populate_record(v_old, p_changes - ARRAY['id', 'student_id', 'school_year_id']);
  IF p_from IS NOT NULL AND p_from > v_old.start_date THEN
    IF p_from > v_new.end_date OR p_from > v_old.end_date THEN
      RAISE EXCEPTION 'The change starts after the last day';
    END IF;
    UPDATE asp_enrollments SET end_date = p_from - 1, updated_by = auth.uid() WHERE id = p_id;
    v_new.id := gen_random_uuid();
    v_new.start_date := p_from;
    v_new.first_pickup_date := NULL;
    v_new.created_at := now();
    v_new.updated_by := auth.uid();
    INSERT INTO asp_enrollments SELECT v_new.*;
    -- A cancellation still to come now ends the new period.
    INSERT INTO asp_gym_ends(enrollment_id, own_end, written_end)
      SELECT v_new.id, v_new.end_date, v_new.end_date
      WHERE EXISTS (SELECT 1 FROM asp_gym_exits
        WHERE enrollment_id = p_id AND state IN ('leaving', 'unsure'));
    UPDATE asp_gym_exits SET enrollment_id = v_new.id
      WHERE enrollment_id = p_id AND state IN ('leaving', 'unsure');
  ELSE
    UPDATE asp_enrollments SET (start_date, end_date, contract_days, drop_off_days, status, notes,
      school_id, dismissal_time, early_dismissal_time, first_pickup_date, updated_by) = (
      v_new.start_date, v_new.end_date, v_new.contract_days, v_new.drop_off_days, v_new.status,
      v_new.notes, v_new.school_id, v_new.dismissal_time, v_new.early_dismissal_time,
      v_new.first_pickup_date, auth.uid())
    WHERE id = p_id;
  END IF;
  PERFORM asp_write_rpc_audit('enrollment', v_new.id, 'update',
    p_changes || jsonb_build_object('from', p_from));
  RETURN v_new.id;
END;
$$;

-- Moves a year's dates, and with them everyone who starts on its first day or stays to its last.
CREATE FUNCTION public.asp_save_year(p_id uuid, p_values jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_old asp_school_years%ROWTYPE;
  v_new asp_school_years%ROWTYPE;
BEGIN
  PERFORM asp_require_rpc_role();
  PERFORM asp_require_open_year(p_id);
  SELECT * INTO v_old FROM asp_school_years WHERE id = p_id FOR UPDATE;
  v_new := jsonb_populate_record(v_old, p_values);
  IF EXISTS (SELECT 1 FROM asp_enrollments WHERE school_year_id = p_id AND status <> 'cancelled'
    AND (end_date < v_new.starts_on OR start_date > v_new.ends_on)) THEN
    RAISE EXCEPTION 'A child is enrolled only outside those dates';
  END IF;
  UPDATE asp_school_years SET starts_on = v_new.starts_on, ends_on = v_new.ends_on,
    dates_confirmed = v_new.dates_confirmed, reply_by = v_new.reply_by, base_week = v_new.base_week,
    class_start = v_new.class_start, updated_by = auth.uid() WHERE id = p_id;
  IF (v_new.starts_on, v_new.ends_on) IS DISTINCT FROM (v_old.starts_on, v_old.ends_on) THEN
    DELETE FROM asp_enrollments WHERE school_year_id = p_id AND status = 'cancelled'
      AND (end_date < v_new.starts_on OR start_date > v_new.ends_on);
    UPDATE asp_gym_ends ends SET
      own_end = CASE WHEN own_end >= LEAST(v_old.ends_on, v_new.ends_on) THEN v_new.ends_on ELSE own_end END,
      written_end = CASE WHEN written_end >= LEAST(v_old.ends_on, v_new.ends_on) THEN v_new.ends_on
        ELSE written_end END
    FROM asp_enrollments enrollment
    WHERE enrollment.id = ends.enrollment_id AND enrollment.school_year_id = p_id;
    UPDATE asp_enrollments SET
      start_date = CASE WHEN start_date <= GREATEST(v_old.starts_on, v_new.starts_on)
        THEN v_new.starts_on ELSE start_date END,
      end_date = CASE WHEN end_date >= LEAST(v_old.ends_on, v_new.ends_on)
        THEN v_new.ends_on ELSE end_date END
    WHERE school_year_id = p_id;
  END IF;
  PERFORM asp_write_rpc_audit('school_year', p_id, 'update', p_values);
END;
$$;

DELETE FROM public.asp_settings WHERE key IN ('program_start', 'program_end');

REVOKE ALL ON FUNCTION public.asp_current_year() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_require_open_year(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_school_times_this_year() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_enrollment_in_year() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_children_on(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_refresh_statuses() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_update_child(uuid, uuid, jsonb, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_change_enrollment(uuid, date, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_save_year(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asp_refresh_statuses() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asp_update_child(uuid, uuid, jsonb, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asp_change_enrollment(uuid, date, jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asp_save_year(uuid, jsonb) TO authenticated, service_role;
