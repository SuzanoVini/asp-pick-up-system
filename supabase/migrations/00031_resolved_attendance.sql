-- The calculated answer, kept apart from what was set by hand so undoing that is possible.
ALTER TABLE asp_daily_attendance
  ADD COLUMN resolved_status text CHECK (resolved_status IN ('P', 'A', 'N', 'E', 'ED', 'D')),
  ADD COLUMN resolved_dismissal_time time,
  ADD COLUMN needs_booster boolean;

ALTER TABLE asp_route_plan_students ADD COLUMN dismissal_time time;

CREATE FUNCTION public.asp_today()
RETURNS date
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  -- An unknown time zone falls back, as it does in the app, rather than stopping every save.
  SELECT (now() AT TIME ZONE COALESCE((
    SELECT zone.name FROM asp_settings setting
    JOIN pg_timezone_names zone ON zone.name = setting.value #>> '{}'
    WHERE setting.key = 'timezone'
  ), 'America/Vancouver'))::date;
$$;
REVOKE ALL ON FUNCTION public.asp_today() FROM PUBLIC, anon, authenticated;

-- One change to a day at a time, until the transaction ends.
CREATE FUNCTION public.asp_lock_day(p_date date)
RETURNS void
LANGUAGE sql
AS $$
  SELECT pg_advisory_xact_lock(hashtext('asp_day'), p_date - '2000-01-01'::date);
$$;
REVOKE ALL ON FUNCTION public.asp_lock_day(date) FROM PUBLIC, anon, authenticated;

-- Brings a draft plan in line with that day's attendance. Past days never change.
CREATE OR REPLACE FUNCTION public.sync_draft_route_plan_from_attendance(p_date date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan asp_route_plans%ROWTYPE;
  v_route_id uuid;
BEGIN
  IF p_date < public.asp_today() THEN RETURN; END IF;
  SELECT * INTO v_plan FROM asp_route_plans
  WHERE plan_date = p_date AND status = 'draft' FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  INSERT INTO asp_route_plan_students(
    plan_id, student_id, school_id, attendance_status, dismissal_time, drop_off_only, needs_booster,
    student_name_snapshot, school_name_snapshot, created_by, updated_by
  )
  SELECT v_plan.id, student.id, student.school_id,
    COALESCE(attendance.resolved_status, attendance.status),
    COALESCE(attendance.resolved_dismissal_time, attendance.effective_dismissal_time),
    COALESCE(attendance.resolved_status, attendance.status) = 'D',
    COALESCE(attendance.needs_booster, age(p_date, student.date_of_birth) < interval '9 years', false),
    student.name, COALESCE(school.name, 'Unassigned school'), auth.uid(), auth.uid()
  FROM asp_daily_attendance attendance
  JOIN asp_students student ON student.id = attendance.student_id AND student.status = 'active'
  LEFT JOIN asp_schools school ON school.id = student.school_id
  WHERE attendance.date = p_date
  ON CONFLICT (plan_id, student_id) DO UPDATE SET
    school_id = EXCLUDED.school_id,
    attendance_status = EXCLUDED.attendance_status,
    dismissal_time = EXCLUDED.dismissal_time,
    drop_off_only = EXCLUDED.drop_off_only,
    needs_booster = EXCLUDED.needs_booster,
    student_name_snapshot = EXCLUDED.student_name_snapshot,
    school_name_snapshot = EXCLUDED.school_name_snapshot,
    updated_by = auth.uid();

  DELETE FROM asp_route_plan_students plan_student
  WHERE plan_student.plan_id = v_plan.id AND NOT EXISTS (
    SELECT 1 FROM asp_daily_attendance attendance
    JOIN asp_students student ON student.id = attendance.student_id AND student.status = 'active'
    WHERE attendance.date = p_date AND attendance.student_id = plan_student.student_id
  );

  -- Unseat anyone who is no longer collected from a school today.
  WITH unseated AS (
    DELETE FROM asp_route_stops stop USING asp_routes route
    WHERE route.id = stop.route_id AND route.plan_id = v_plan.id AND route.status <> 'completed'
      AND NOT EXISTS (
        SELECT 1 FROM asp_route_plan_students plan_student
        WHERE plan_student.plan_id = v_plan.id AND plan_student.student_id = stop.student_id
          AND plan_student.attendance_status IN ('P', 'E', 'ED')
          AND plan_student.school_id IS NOT NULL
      )
    RETURNING stop.route_id
  )
  UPDATE asp_routes SET status = 'stale' WHERE id IN (SELECT route_id FROM unseated);

  UPDATE asp_route_stops stop SET
    school_id = plan_student.school_id,
    needs_booster = plan_student.needs_booster,
    student_name_snapshot = plan_student.student_name_snapshot,
    school_name_snapshot = plan_student.school_name_snapshot,
    school_address_snapshot = school.address,
    dismissal_time_snapshot = COALESCE(plan_student.dismissal_time, school.standard_dismissal_time),
    updated_by = auth.uid()
  FROM asp_route_plan_students plan_student
  JOIN asp_schools school ON school.id = plan_student.school_id, asp_routes route
  WHERE plan_student.plan_id = v_plan.id AND plan_student.student_id = stop.student_id
    AND route.id = stop.route_id AND route.plan_id = v_plan.id AND route.status <> 'completed';

  UPDATE asp_route_plans plan SET
    present_count = counts.present_count,
    routable_count = counts.routable_count,
    drop_off_count = counts.drop_off_count,
    absent_count = counts.absent_count,
    school_count = counts.school_count,
    generated_at = now(),
    updated_by = auth.uid()
  FROM (
    SELECT
      COUNT(*) FILTER (WHERE is_present)::integer AS present_count,
      COUNT(*) FILTER (WHERE is_present AND school_id IS NOT NULL)::integer AS routable_count,
      COUNT(*) FILTER (WHERE attendance_status = 'D')::integer AS drop_off_count,
      COUNT(*) FILTER (WHERE attendance_status = 'A')::integer AS absent_count,
      COUNT(DISTINCT school_id) FILTER (WHERE is_present)::integer AS school_count
    FROM (
      SELECT *, attendance_status IN ('P', 'E', 'ED') AS is_present
      FROM asp_route_plan_students WHERE plan_id = v_plan.id
    ) students
  ) counts
  WHERE plan.id = v_plan.id;

  FOR v_route_id IN SELECT id FROM asp_routes WHERE plan_id = v_plan.id LOOP
    PERFORM public.resequence_route_stops_internal(v_route_id);
  END LOOP;
END;
$$;

CREATE FUNCTION public.asp_sync_plan(p_date date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.require_rpc_role();
  PERFORM public.sync_draft_route_plan_from_attendance(p_date);
END;
$$;

-- Saves a day's calculated attendance. A status set by hand is kept.
CREATE FUNCTION public.asp_save_attendance(p_date date, p_rows jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.require_rpc_role();
  PERFORM public.asp_lock_day(p_date);
  INSERT INTO asp_daily_attendance AS saved (
    student_id, date, status, original_status, effective_dismissal_time, applied_rule_ids,
    resolved_status, resolved_dismissal_time, needs_booster, created_by, updated_by
  )
  SELECT row.student_id, p_date, row.status, row.status, row.dismissal_time, row.applied_rule_ids,
    row.status, row.dismissal_time, row.needs_booster, auth.uid(), auth.uid()
  FROM jsonb_to_recordset(p_rows) AS row(
    student_id uuid, status text, dismissal_time time, needs_booster boolean, applied_rule_ids uuid[],
    is_manual boolean, manual_time time, is_outside_program boolean
  )
  LEFT JOIN asp_daily_attendance current
    ON current.student_id = row.student_id AND current.date = p_date
  -- Skip a row calculated before someone set or cleared this child's status by hand.
  WHERE current.id IS NULL OR row.is_outside_program OR (
    row.is_manual = current.is_manual_override
    AND (NOT row.is_manual OR (row.status = current.status
      AND row.manual_time IS NOT DISTINCT FROM current.effective_dismissal_time))
  )
  ON CONFLICT (student_id, date) DO UPDATE SET
    status = CASE WHEN saved.is_manual_override THEN saved.status ELSE EXCLUDED.status END,
    original_status = CASE WHEN saved.is_manual_override
      THEN saved.original_status ELSE EXCLUDED.original_status END,
    effective_dismissal_time = CASE WHEN saved.is_manual_override
      THEN saved.effective_dismissal_time ELSE EXCLUDED.effective_dismissal_time END,
    applied_rule_ids = EXCLUDED.applied_rule_ids,
    resolved_status = EXCLUDED.resolved_status,
    resolved_dismissal_time = EXCLUDED.resolved_dismissal_time,
    needs_booster = EXCLUDED.needs_booster,
    materialized_at = now(),
    updated_by = auth.uid();

  PERFORM public.sync_draft_route_plan_from_attendance(p_date);
END;
$$;

-- For the version of the app deployed before this one. As before, plus the resolved values.
CREATE OR REPLACE FUNCTION public.save_attendance_override_and_sync_plan(
  p_student_id uuid,
  p_date date,
  p_status text,
  p_effective_dismissal_time time
)
RETURNS asp_daily_attendance
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attendance asp_daily_attendance%ROWTYPE;
BEGIN
  PERFORM public.require_rpc_role();
  IF p_status IS NULL OR p_status NOT IN ('P', 'A', 'N', 'E', 'ED', 'D') THEN
    RAISE EXCEPTION 'Invalid attendance status';
  END IF;

  INSERT INTO asp_daily_attendance(
    student_id, date, status, original_status, effective_dismissal_time, is_manual_override,
    applied_rule_ids, modified_by, resolved_status, resolved_dismissal_time, created_by, updated_by
  ) VALUES (
    p_student_id, p_date, p_status, p_status, p_effective_dismissal_time, true,
    ARRAY[]::uuid[], 'manual', p_status, p_effective_dismissal_time, auth.uid(), auth.uid()
  )
  ON CONFLICT (student_id, date) DO UPDATE SET
    status = EXCLUDED.status,
    effective_dismissal_time = EXCLUDED.effective_dismissal_time,
    is_manual_override = true,
    modified_by = 'manual',
    resolved_status = EXCLUDED.resolved_status,
    resolved_dismissal_time = EXCLUDED.resolved_dismissal_time,
    materialized_at = now(),
    updated_by = auth.uid()
  RETURNING * INTO v_attendance;

  PERFORM public.sync_draft_route_plan_from_attendance(p_date);
  PERFORM public.write_rpc_audit(
    'attendance', v_attendance.id, 'update',
    jsonb_build_object('student_id', p_student_id, 'date', p_date, 'status', p_status,
      'dismissal_time', p_effective_dismissal_time)
  );
  RETURN v_attendance;
END;
$$;

-- Sets a child's status by hand, or returns it to automatic when p_status is null.
-- p_rows is the child's status recalculated with that change, saved in the same transaction so
-- attendance and seats never disagree.
CREATE FUNCTION public.asp_change_attendance(
  p_student_id uuid,
  p_date date,
  p_status text,
  p_dismissal_time time,
  p_rows jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM public.require_rpc_role();
  PERFORM public.asp_lock_day(p_date);
  IF p_status IS NULL THEN
    UPDATE asp_daily_attendance SET
      is_manual_override = false, effective_dismissal_time = NULL, modified_by = 'system',
      updated_by = auth.uid()
    WHERE student_id = p_student_id AND date = p_date
    RETURNING id INTO v_id;
  ELSE
    IF p_status NOT IN ('P', 'A', 'N', 'E', 'ED', 'D') THEN
      RAISE EXCEPTION 'Invalid attendance status';
    END IF;
    INSERT INTO asp_daily_attendance(
      student_id, date, status, original_status, effective_dismissal_time, is_manual_override,
      applied_rule_ids, modified_by, resolved_status, created_by, updated_by
    ) VALUES (
      p_student_id, p_date, p_status, p_status, p_dismissal_time, true,
      ARRAY[]::uuid[], 'manual', p_status, auth.uid(), auth.uid()
    )
    ON CONFLICT (student_id, date) DO UPDATE SET
      status = EXCLUDED.status,
      effective_dismissal_time = EXCLUDED.effective_dismissal_time,
      is_manual_override = true,
      modified_by = 'manual',
      resolved_status = EXCLUDED.resolved_status,
      updated_by = auth.uid()
    RETURNING id INTO v_id;
  END IF;

  PERFORM public.asp_save_attendance(p_date, p_rows);
  IF v_id IS NOT NULL THEN
    PERFORM public.write_rpc_audit('attendance', v_id, 'update',
      jsonb_build_object('student_id', p_student_id, 'date', p_date,
        'status', COALESCE(p_status, 'automatic'), 'dismissal_time', p_dismissal_time));
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.asp_sync_plan(date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.asp_save_attendance(date, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.asp_change_attendance(uuid, date, text, time, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.asp_sync_plan(date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.asp_save_attendance(date, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.asp_change_attendance(uuid, date, text, time, jsonb) TO authenticated;
