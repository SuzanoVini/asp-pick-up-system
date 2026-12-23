-- Renewals: next year is started from this year's children, every family gives an answer, and extra
-- days or a new school wait on that year's list while the old seat is held. A child who leaves is
-- recorded in the gym app too.

ALTER TABLE public.asp_waitlist
  ADD COLUMN school_year_id uuid REFERENCES public.asp_school_years(id),
  -- A child we know: one coming back, or enrolled and asking for more days or another school.
  ADD COLUMN student_id uuid REFERENCES public.asp_students(id) ON DELETE SET NULL,
  ADD COLUMN start_on date,
  ADD COLUMN offered_days text[],     -- null: every day asked for
  ADD COLUMN wanted_days text[],      -- an enrolled child's whole week, once the request is accepted
  ADD COLUMN request_id uuid;         -- the same family's request for another year
UPDATE public.asp_waitlist SET school_year_id = public.asp_current_year();
ALTER TABLE public.asp_waitlist ALTER COLUMN school_year_id SET NOT NULL;
CREATE INDEX asp_waitlist_year_idx ON public.asp_waitlist (school_year_id);

-- A child-specific schedule copied into a new year waits, switched off, for the owner to confirm it.
ALTER TABLE public.asp_calendar_rules ADD COLUMN to_confirm boolean NOT NULL DEFAULT false;

CREATE FUNCTION public.asp_waitlist_known_child() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_child uuid;
BEGIN
  NEW.school_year_id := COALESCE(NEW.school_year_id, asp_current_year());
  IF TG_OP = 'INSERT' OR (NEW.child_name, NEW.date_of_birth) IS DISTINCT FROM
      (OLD.child_name, OLD.date_of_birth) THEN
    SELECT id INTO v_child FROM asp_students
    WHERE name_normalized = lower(trim(both from NEW.child_name)) AND date_of_birth = NEW.date_of_birth
    ORDER BY created_at LIMIT 1;
    -- A request about an enrolled child stays theirs.
    NEW.student_id := COALESCE(v_child, CASE WHEN TG_OP = 'INSERT' OR NEW.wanted_days IS NOT NULL
      THEN NEW.student_id END);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER asp_waitlist_known_child BEFORE INSERT OR UPDATE ON public.asp_waitlist
  FOR EACH ROW EXECUTE FUNCTION public.asp_waitlist_known_child();
UPDATE public.asp_waitlist entry SET student_id = student.id FROM public.asp_students student
WHERE entry.status IN ('waiting', 'offered') AND entry.date_of_birth = student.date_of_birth
  AND lower(trim(both from entry.child_name)) = student.name_normalized;

-- Adds a child to a later year as "No answer yet", with the school and week they have at the end of
-- the year before. Nothing when they already have an answer there, or said they won't be back. A
-- membership that stopped in the last two weeks still finished the year. Returns the new enrollment.
-- p_early: also for a child who leaves before the end and is coming back.
CREATE FUNCTION public.asp_renew_child(
  p_student_id uuid, p_year_id uuid, p_reply_by date DEFAULT NULL, p_early boolean DEFAULT false
) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_year asp_school_years%ROWTYPE;
  v_id uuid;
BEGIN
  SELECT * INTO v_year FROM asp_school_years WHERE id = p_year_id;
  INSERT INTO asp_enrollments(student_id, start_date, end_date, contract_days, drop_off_days, status,
    school_id, dismissal_time, early_dismissal_time, home_address, uses_home_drop_off, renewed_from,
    reply_by, created_by, updated_by)
  SELECT last.student_id, v_year.starts_on, v_year.ends_on, last.contract_days, last.drop_off_days,
    'pending', last.school_id, last.dismissal_time, last.early_dismissal_time, last.home_address,
    last.uses_home_drop_off, last.id, COALESCE(p_reply_by, v_year.reply_by), auth.uid(), auth.uid()
  FROM asp_enrollments last JOIN asp_school_years before ON before.id = last.school_year_id
  WHERE last.student_id = p_student_id AND last.status <> 'cancelled'
    AND (p_early OR last.end_date >= before.ends_on - 14) AND last.closed_reason IS DISTINCT FROM 'not_returning'
    AND before.starts_on = (SELECT max(starts_on) FROM asp_school_years
      WHERE starts_on < v_year.starts_on)
    AND NOT EXISTS (SELECT 1 FROM asp_enrollments known
      WHERE known.student_id = p_student_id AND known.school_year_id = p_year_id)
  ORDER BY last.end_date DESC LIMIT 1
  RETURNING id INTO v_id;
  -- Already on that year's list: what goes beyond the seat now held is a request of theirs.
  UPDATE asp_waitlist entry SET wanted_days = asked.wanted,
    intended_days = CASE WHEN asked.beyond = '{}' THEN asked.wanted ELSE asked.beyond END,
    status = CASE WHEN asked.beyond = '{}' THEN 'enrolled' ELSE entry.status END
  FROM (SELECT waiting.id, waiting.intended_days AS wanted,
      ARRAY(SELECT day FROM unnest(waiting.intended_days) day
        WHERE waiting.school_id IS DISTINCT FROM held.school_id OR day <> ALL(held.contract_days)) AS beyond
    FROM asp_waitlist waiting JOIN asp_enrollments held ON held.id = v_id
    WHERE waiting.student_id = p_student_id AND waiting.school_year_id = p_year_id
      AND waiting.wanted_days IS NULL AND waiting.status IN ('waiting', 'offered')) asked
  WHERE entry.id = asked.id;
  RETURN v_id;
END;
$$;

-- Once a year is started, a child who joins this one is asked about it like the others.
CREATE OR REPLACE FUNCTION public.asp_enrollment_changed() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF TG_OP <> 'DELETE' AND NEW.status = 'active' THEN
    PERFORM asp_renew_child(NEW.student_id, next.id)
    FROM asp_school_years this JOIN asp_school_years next ON next.starts_on =
      (SELECT min(starts_on) FROM asp_school_years WHERE starts_on > this.ends_on)
    WHERE this.id = NEW.school_year_id AND next.renewals_opened_on IS NOT NULL
      AND this.ends_on >= asp_today() AND NEW.end_date >= this.ends_on;
  END IF;
  PERFORM asp_refresh_student_status(COALESCE(NEW.student_id, OLD.student_id));
  RETURN NULL;
END;
$$;

-- Starts a year: everyone enrolled to the end of the one before is asked. Doing it twice does nothing.
CREATE FUNCTION public.asp_start_year(p_year_id uuid, p_reply_by date DEFAULT NULL) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_year asp_school_years%ROWTYPE;
  v_before asp_school_years%ROWTYPE;
  v_count integer;
BEGIN
  PERFORM asp_require_rpc_role();
  PERFORM asp_require_open_year(p_year_id);
  SELECT * INTO v_year FROM asp_school_years WHERE id = p_year_id FOR UPDATE;
  SELECT * INTO v_before FROM asp_school_years WHERE starts_on < v_year.starts_on
    ORDER BY starts_on DESC LIMIT 1;
  IF v_year.renewals_opened_on IS NOT NULL OR v_before.id IS NULL THEN RETURN 0; END IF;
  UPDATE asp_school_years SET renewals_opened_on = asp_today(),
    reply_by = COALESCE(p_reply_by, reply_by), updated_by = auth.uid()
  WHERE id = p_year_id;

  SELECT count(asp_renew_child(student_id, p_year_id)) INTO v_count
  FROM (SELECT DISTINCT student_id FROM asp_enrollments
    WHERE school_year_id = v_before.id AND status <> 'cancelled') them;
  UPDATE asp_enrollments SET reply_by = COALESCE(p_reply_by, v_year.reply_by)
  WHERE school_year_id = p_year_id AND status = 'pending' AND reply_by IS NULL;

  INSERT INTO asp_school_year_schools(school_year_id, school_id, standard_dismissal_time,
    early_dismissal_time, weekday_dismissal_times, service)
  SELECT p_year_id, school_id, standard_dismissal_time, early_dismissal_time, weekday_dismissal_times,
    CASE service WHEN 'stop' THEN 'stop' ELSE 'automatic' END
  FROM asp_school_year_schools WHERE school_year_id = v_before.id
  ON CONFLICT DO NOTHING;

  INSERT INTO asp_calendar_rules(rule_type, target_type, target_student_id, start_date, end_date,
    days_of_week, switch_from_to, start_week, early_dismissal_time, description, is_active, to_confirm)
  SELECT rule.rule_type, rule.target_type, rule.target_student_id, v_year.starts_on, v_year.ends_on,
    rule.days_of_week, rule.switch_from_to, rule.start_week, rule.early_dismissal_time, rule.description,
    false, true
  FROM asp_calendar_rules rule
  WHERE rule.is_active AND rule.rule_type IN ('Student Recurring Schedule', 'Attends Every Other Week')
    AND rule.end_date >= v_before.ends_on AND rule.start_date < v_year.starts_on
    AND EXISTS (SELECT 1 FROM asp_enrollments enrollment WHERE enrollment.school_year_id = p_year_id
      AND enrollment.student_id = rule.target_student_id AND enrollment.renewed_from IS NOT NULL);
  -- One that ran on past its year is this year's from here on only once confirmed.
  UPDATE asp_calendar_rules SET end_date = v_before.ends_on
  WHERE is_active AND rule_type IN ('Student Recurring Schedule', 'Attends Every Other Week')
    AND end_date > v_before.ends_on AND start_date <= v_before.ends_on;

  -- Always one more year ahead, so a family can ask for it.
  INSERT INTO asp_school_years(starts_on, ends_on)
  SELECT (v_year.starts_on + interval '1 year')::date, (v_year.ends_on + interval '1 year')::date
  WHERE NOT EXISTS (SELECT 1 FROM asp_school_years WHERE starts_on > v_year.starts_on);
  PERFORM asp_refresh_student_status();
  PERFORM asp_write_rpc_audit('school_year', p_year_id, 'update',
    jsonb_build_object('started_with', v_count));
  RETURN v_count;
END;
$$;

-- Takes a start back, only while nobody has been asked and nothing was decided.
CREATE FUNCTION public.asp_undo_start_year(p_year_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM asp_require_rpc_role();
  PERFORM 1 FROM asp_school_years WHERE id = p_year_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM asp_enrollments WHERE school_year_id = p_year_id
      AND (renewed_from IS NULL OR status <> 'pending' OR asked_on IS NOT NULL
        OR paperwork_done_on IS NOT NULL))
    OR EXISTS (SELECT 1 FROM asp_waitlist WHERE school_year_id = p_year_id AND wanted_days IS NOT NULL)
    OR EXISTS (SELECT 1 FROM asp_school_year_schools
      WHERE school_year_id = p_year_id AND confirmed_on IS NOT NULL) THEN
    RAISE EXCEPTION 'Something was already recorded for that year, so it can only be corrected one by one';
  END IF;
  DELETE FROM asp_calendar_rules USING asp_school_years year
    WHERE year.id = p_year_id AND to_confirm AND start_date = year.starts_on;
  -- A child who left early and is coming back was entered before the start.
  DELETE FROM asp_enrollments later USING asp_enrollments last
    WHERE later.school_year_id = p_year_id AND last.id = later.renewed_from
      AND last.closed_reason IS DISTINCT FROM 'left';
  DELETE FROM asp_school_year_schools WHERE school_year_id = p_year_id;
  UPDATE asp_school_years SET renewals_opened_on = NULL, updated_by = auth.uid() WHERE id = p_year_id;
  PERFORM asp_refresh_student_status();
  PERFORM asp_write_rpc_audit('school_year', p_year_id, 'update', '{"started": null}');
END;
$$;

-- A family's answer. "Not coming" frees the seat and closes what they had asked for.
CREATE FUNCTION public.asp_answer_renewal(p_enrollment_id uuid, p_answer text, p_reason text DEFAULT NULL)
  RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_row asp_enrollments%ROWTYPE;
BEGIN
  PERFORM asp_require_rpc_role();
  SELECT * INTO v_row FROM asp_enrollments WHERE id = p_enrollment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That enrollment no longer exists'; END IF;
  PERFORM asp_require_open_year(v_row.school_year_id);
  PERFORM 1 FROM asp_school_years WHERE id = v_row.school_year_id FOR UPDATE;
  IF p_answer NOT IN ('coming', 'waiting', 'not_coming')
    OR (p_answer = 'not_coming') IS DISTINCT FROM (p_reason IS NOT NULL) THEN
    RAISE EXCEPTION 'Not an answer';
  END IF;
  UPDATE asp_enrollments SET
    status = CASE p_answer WHEN 'coming' THEN 'active' WHEN 'waiting' THEN 'pending' ELSE 'cancelled' END,
    answered_on = CASE WHEN p_answer <> 'waiting' THEN asp_today() END,
    closed_reason = p_reason, updated_by = auth.uid()
  WHERE id = p_enrollment_id;
  IF p_answer = 'not_coming' THEN
    UPDATE asp_waitlist SET status = 'declined', updated_by = auth.uid()
    WHERE student_id = v_row.student_id AND school_year_id = v_row.school_year_id
      AND wanted_days IS NOT NULL AND status IN ('waiting', 'offered');
  END IF;
  PERFORM asp_write_rpc_audit('enrollment', p_enrollment_id, 'update',
    jsonb_build_object('answer', p_answer, 'reason', p_reason));
END;
$$;

-- "Yes, with changes". Fewer days apply at once. More days, or another school, wait on that year's
-- list, ahead of new families, and the seat they have is held until the request is accepted.
-- Returns the request, or null when there was nothing to wait for.
CREATE FUNCTION public.asp_request_change(
  p_enrollment_id uuid, p_days text[], p_school_id uuid, p_notes text DEFAULT NULL,
  p_coming boolean DEFAULT false
) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_row asp_enrollments%ROWTYPE;
  v_extra text[];
  v_since date;
  v_request uuid;
BEGIN
  PERFORM asp_require_rpc_role();
  SELECT * INTO v_row FROM asp_enrollments WHERE id = p_enrollment_id FOR UPDATE;
  IF NOT FOUND OR v_row.status = 'cancelled' THEN RAISE EXCEPTION 'That enrollment no longer exists'; END IF;
  PERFORM asp_require_open_year(v_row.school_year_id);
  IF COALESCE(cardinality(p_days), 0) = 0 THEN RAISE EXCEPTION 'Choose at least one day'; END IF;
  PERFORM 1 FROM asp_school_years WHERE id = v_row.school_year_id FOR UPDATE;
  IF p_coming THEN PERFORM asp_answer_renewal(p_enrollment_id, 'coming'); END IF;
  v_extra := ARRAY(SELECT day FROM unnest(p_days) day
    WHERE p_school_id <> v_row.school_id OR day <> ALL(v_row.contract_days));
  -- A swap waits as a whole: the old day is given up only when the new one is certain.
  IF cardinality(v_extra) = 0 AND NOT v_row.contract_days <@ p_days THEN
    PERFORM asp_change_enrollment(p_enrollment_id,
      CASE WHEN v_row.start_date <= asp_today() THEN asp_today() + 1 END,
      jsonb_build_object('contract_days', p_days));
  END IF;

  -- Asking again replaces the earlier request, and keeps its date.
  SELECT min(waitlisted_on) INTO v_since FROM asp_waitlist
  WHERE student_id = v_row.student_id AND wanted_days IS NOT NULL
    AND school_year_id = v_row.school_year_id AND status IN ('waiting', 'offered');
  DELETE FROM asp_waitlist WHERE student_id = v_row.student_id AND wanted_days IS NOT NULL
    AND school_year_id = v_row.school_year_id AND status IN ('waiting', 'offered');
  IF cardinality(v_extra) > 0 THEN
    INSERT INTO asp_waitlist(child_name, date_of_birth, school_id, parent_name, parent_email,
      parent_phone, intended_days, waitlisted_on, school_year_id, student_id, wanted_days, notes,
      created_by, updated_by)
    SELECT student.name, student.date_of_birth, p_school_id, parent.name, parent.email, parent.phone,
      v_extra, COALESCE(v_since, asp_today()), v_row.school_year_id, student.id, p_days, NULLIF(trim(p_notes), ''),
      auth.uid(), auth.uid()
    FROM asp_students student LEFT JOIN LATERAL (SELECT * FROM asp_guardians
      WHERE student_id = student.id ORDER BY is_primary DESC, created_at LIMIT 1) parent ON true
    WHERE student.id = v_row.student_id
    RETURNING id INTO v_request;
  END IF;
  PERFORM asp_write_rpc_audit('enrollment', p_enrollment_id, 'update',
    jsonb_build_object('asked_for_days', p_days, 'asked_for_school', p_school_id));
  RETURN v_request;
END;
$$;

-- Gives an enrolled child what they asked for, or some of the days: the old seat is swapped for the
-- new one in one step, and days that weren't given stay on the list.
CREATE FUNCTION public.asp_accept_request(p_waitlist_id uuid, p_days text[], p_from date DEFAULT NULL)
  RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_entry asp_waitlist%ROWTYPE;
  v_row asp_enrollments%ROWTYPE;
  v_days text[];
  v_left text[];
BEGIN
  PERFORM asp_require_rpc_role();
  SELECT * INTO v_entry FROM asp_waitlist WHERE id = p_waitlist_id FOR UPDATE;
  IF NOT FOUND OR v_entry.status NOT IN ('waiting', 'offered') THEN
    RAISE EXCEPTION 'This entry is no longer waiting';
  END IF;
  PERFORM asp_require_open_year(v_entry.school_year_id);
  IF COALESCE(cardinality(p_days), 0) = 0 OR NOT p_days <@ v_entry.intended_days THEN
    RAISE EXCEPTION 'Choose days they asked for';
  END IF;
  IF v_entry.school_id IS NULL THEN RAISE EXCEPTION 'Add their new school to Schools first'; END IF;
  SELECT * INTO v_row FROM asp_enrollments
  WHERE student_id = v_entry.student_id AND school_year_id = v_entry.school_year_id
    AND status <> 'cancelled' AND end_date >= asp_today()
  ORDER BY start_date DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'They are not enrolled that year: enroll them instead'; END IF;

  SELECT array_agg(day ORDER BY place) INTO v_days
  FROM unnest(ARRAY['Mon', 'Tue', 'Wed', 'Thu', 'Fri']) WITH ORDINALITY AS week(day, place)
  WHERE day = ANY(p_days) OR (v_entry.school_id = v_row.school_id AND day = ANY(v_row.contract_days)
    AND day = ANY(COALESCE(v_entry.wanted_days, v_row.contract_days)));
  PERFORM asp_change_enrollment(v_row.id,
    CASE WHEN GREATEST(p_from, asp_today() + 1) > v_row.start_date
      THEN GREATEST(p_from, asp_today() + 1) END,
    jsonb_build_object('contract_days', v_days, 'status', 'active', 'school_id', v_entry.school_id)
    || CASE WHEN v_entry.school_id <> v_row.school_id
      THEN '{"dismissal_time": null, "early_dismissal_time": null}'::jsonb ELSE '{}' END);

  UPDATE asp_enrollments SET answered_on = COALESCE(answered_on, asp_today())
  WHERE student_id = v_entry.student_id AND school_year_id = v_entry.school_year_id
    AND status = 'active';
  SELECT array_agg(day) INTO v_left FROM unnest(v_entry.intended_days) day WHERE day <> ALL(p_days);
  UPDATE asp_waitlist SET
    status = CASE WHEN v_left IS NULL THEN 'enrolled' ELSE 'waiting' END,
    intended_days = COALESCE(v_left, intended_days), offered_days = NULL, offered_on = NULL,
    reply_by = NULL, updated_by = auth.uid()
  WHERE id = p_waitlist_id;
  PERFORM asp_write_rpc_audit('enrollment', v_row.id, 'update',
    jsonb_build_object('accepted_days', p_days, 'left_on_the_list', v_left));
END;
$$;

-- A child leaves. ASP sets the last day, and the gym gets the record, so nobody enters it twice.
-- p_gym: 'asp_ended' keeps regular classes, 'left' leaves the gym. Returns whether the gym knows them.
CREATE FUNCTION public.asp_leave(
  p_student_id uuid, p_last_day date, p_gym text, p_next_year boolean, p_reason text DEFAULT NULL
) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_student asp_students%ROWTYPE;
  v_row asp_enrollments%ROWTYPE;
  v_member members%ROWTYPE;
  v_next uuid;
BEGIN
  PERFORM asp_require_rpc_role();
  IF p_gym NOT IN ('asp_ended', 'left') THEN RAISE EXCEPTION 'Not a choice'; END IF;
  PERFORM asp_link_members();
  SELECT * INTO v_student FROM asp_students WHERE id = p_student_id FOR UPDATE;
  SELECT * INTO v_row FROM asp_enrollments
  WHERE student_id = p_student_id AND status = 'active' AND p_last_day BETWEEN start_date AND end_date;
  IF NOT FOUND THEN RAISE EXCEPTION 'They are not enrolled on that day'; END IF;
  PERFORM asp_require_open_year(v_row.school_year_id);
  SELECT * INTO v_member FROM members WHERE id = v_student.member_id;
  -- Coming back in September: the seat is asked for now, while this enrollment still says how.
  IF p_next_year THEN
    SELECT id INTO v_next FROM asp_school_years
      WHERE starts_on > (SELECT ends_on FROM asp_school_years WHERE id = v_row.school_year_id)
      ORDER BY starts_on LIMIT 1;
    PERFORM asp_renew_child(p_student_id, v_next, NULL, true);
    IF NOT EXISTS (SELECT 1 FROM asp_enrollments WHERE student_id = p_student_id
        AND school_year_id = v_next AND status <> 'cancelled') THEN
      UPDATE asp_enrollments SET status = 'pending', closed_reason = NULL, answered_on = NULL
      WHERE id = (SELECT id FROM asp_enrollments WHERE student_id = p_student_id
        AND school_year_id = v_next ORDER BY updated_at DESC LIMIT 1);
      IF NOT FOUND THEN RAISE EXCEPTION 'No seat could be held for next year. Add it in Enrollments'; END IF;
    END IF;
  END IF;

  IF v_member.id IS NOT NULL THEN
    -- An email about the same exit is already there: it only learns what happened.
    UPDATE cancellations SET kind = p_gym, details_done_at = now()
    WHERE id = (SELECT id FROM cancellations
      WHERE undone_on IS NULL AND date BETWEEN p_last_day - 45 AND p_last_day + 45
        AND (zp_person_id = v_member.zp_person_id
          OR (zp_person_id IS NULL AND name_normalized = v_member.name_normalized))
      ORDER BY zp_person_id IS NULL, abs(date - p_last_day) LIMIT 1);
    IF NOT FOUND THEN
      INSERT INTO cancellations(name, date, kind, source, reason, month, year, zp_person_id,
        received_on, details_done_at)
      VALUES (v_member.name, p_last_day, p_gym, 'asp', NULLIF(trim(p_reason), ''),
        to_char(p_last_day, 'FMMonth'), extract(year FROM p_last_day)::int, v_member.zp_person_id,
        asp_today(), now())
      ON CONFLICT (name_normalized, date) DO UPDATE SET kind = EXCLUDED.kind, undone_on = NULL,
        undone_reason = NULL, details_done_at = now();
    END IF;
  END IF;

  UPDATE asp_enrollments SET status = 'cancelled', closed_reason = 'left', updated_by = auth.uid()
  WHERE student_id = p_student_id AND school_year_id = v_row.school_year_id AND status <> 'cancelled'
    AND start_date > p_last_day;
  -- The owner's day stands, whatever date Zen Planner's email brings.
  UPDATE asp_gym_ends SET own_end = p_last_day WHERE enrollment_id = v_row.id;
  UPDATE asp_enrollments SET end_date = p_last_day,
    closed_reason = CASE WHEN p_next_year THEN 'left' ELSE 'not_returning' END, updated_by = auth.uid()
  WHERE id = v_row.id;
  IF NOT p_next_year THEN
    PERFORM asp_answer_renewal(later.id, 'not_coming', 'not_returning')
    FROM asp_enrollments later WHERE later.student_id = p_student_id AND later.status <> 'cancelled'
      AND later.start_date > v_row.end_date;
  END IF;
  PERFORM asp_apply_gym_exits();
  PERFORM asp_write_rpc_audit('enrollment', v_row.id, 'update',
    jsonb_build_object('leaves_on', p_last_day, 'gym', p_gym, 'next_year', p_next_year));
  RETURN v_member.id IS NOT NULL;
END;
$$;

-- An email about someone the pick-up section already knows about. One exit stays one record; and an
-- after-school child whose membership stops once the school year has ended has finished it, not left the
-- gym, unless the family said they aren't coming back.
CREATE FUNCTION public.asp_gym_new_cancellation() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_known cancellations%ROWTYPE;
BEGIN
  BEGIN
    SELECT known.* INTO v_known FROM cancellations known
    WHERE known.source = 'asp' AND known.undone_on IS NULL
      AND known.name_normalized = lower(trim(both from NEW.name))
      AND known.date BETWEEN NEW.date - 45 AND NEW.date + 45
    ORDER BY known.created_at DESC LIMIT 1;
    IF FOUND THEN
      NEW.kind := v_known.kind;
      NEW.details_done_at := now();
      IF v_known.date <> NEW.date THEN
        UPDATE cancellations SET undone_on = asp_today(), undone_reason = 'replaced'
        WHERE id = v_known.id;
      END IF;
    ELSIF COALESCE(NEW.kind, 'left') = 'left' AND EXISTS (
      SELECT 1 FROM asp_students student JOIN members member ON member.id = student.member_id
      JOIN asp_enrollments enrollment ON enrollment.student_id = student.id
        AND enrollment.status = 'active'
      JOIN asp_school_years year ON year.id = enrollment.school_year_id
        AND enrollment.end_date >= year.ends_on
      WHERE member.name_normalized = lower(trim(both from NEW.name))
        AND NEW.date BETWEEN year.ends_on AND year.ends_on + 14
        AND NOT EXISTS (SELECT 1 FROM asp_enrollments later WHERE later.student_id = student.id
          AND later.start_date > year.ends_on AND later.closed_reason = 'not_returning')
    ) THEN
      NEW.kind := 'asp_ended';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'asp_gym_new_cancellation failed: %', SQLERRM;
  END;
  RETURN NEW;
END;
$$;
CREATE TRIGGER asp_gym_new_cancellation BEFORE INSERT ON public.cancellations
  FOR EACH ROW WHEN (NEW.source = 'cron') EXECUTE FUNCTION public.asp_gym_new_cancellation();

-- Enrolling from the list: the days must be in the year asked for, and days that couldn't be offered
-- stay on the list as that child's own request.
CREATE OR REPLACE FUNCTION pg_temp.patch(p_function regproc, p_old text, p_new text) RETURNS void
    LANGUAGE plpgsql AS $$
DECLARE
  v_body text := pg_get_functiondef(p_function);
BEGIN
  IF position(p_old IN v_body) = 0 THEN RAISE EXCEPTION '% has no "%"', p_function, p_old; END IF;
  EXECUTE replace(v_body, p_old, p_new);
END;
$$;
SELECT pg_temp.patch('public.asp_enroll_from_waitlist', '  RETURN v_student;', $patch$
  IF v_entry.offered_days IS NOT NULL AND NOT v_entry.intended_days <@ v_entry.offered_days THEN
    INSERT INTO asp_waitlist(child_name, date_of_birth, school_id, parent_name, parent_email,
      parent_phone, intended_days, waitlisted_on, school_year_id, student_id, wanted_days, notes,
      created_by, updated_by)
    SELECT v_entry.child_name, v_entry.date_of_birth, v_school, v_entry.parent_name,
      v_entry.parent_email, v_entry.parent_phone,
      ARRAY(SELECT day FROM unnest(v_entry.intended_days) day WHERE day <> ALL(v_entry.offered_days)),
      v_entry.waitlisted_on, v_entry.school_year_id, v_student, v_entry.intended_days, v_entry.notes,
      auth.uid(), auth.uid();
  END IF;
  RETURN v_student;$patch$);
SELECT pg_temp.patch('public.asp_enroll_from_waitlist',
  '  -- Its school changed since the form was opened', $patch$
  IF EXISTS (SELECT 1 FROM asp_school_years WHERE id = v_entry.school_year_id
    AND ends_on >= asp_today()
    AND (p_enrollment->>'start_date')::date NOT BETWEEN starts_on AND ends_on) THEN
    RAISE EXCEPTION 'They asked for another school year: check the start date';
  END IF;
  -- Its school changed since the form was opened$patch$);

-- One cancellation replaced by another isn't someone staying.
SELECT pg_temp.patch('public.asp_gym_notices',
  'WHEN ''returned'' THEN exit.changed_at > now() - interval ''7 days''',
  'WHEN ''returned'' THEN exit.changed_at > now() - interval ''7 days''
      AND NOT EXISTS (SELECT 1 FROM cancellations
        WHERE id = exit.cancellation_id AND undone_reason = ''replaced'')');

REVOKE ALL ON FUNCTION public.asp_waitlist_known_child() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_gym_new_cancellation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_renew_child(uuid, uuid, date, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_start_year(uuid, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_undo_start_year(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_answer_renewal(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_request_change(uuid, text[], uuid, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_accept_request(uuid, text[], date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_leave(uuid, date, text, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asp_start_year(uuid, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asp_undo_start_year(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asp_answer_renewal(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asp_request_change(uuid, text[], uuid, text, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asp_accept_request(uuid, text[], date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asp_leave(uuid, date, text, boolean, text) TO authenticated, service_role;
