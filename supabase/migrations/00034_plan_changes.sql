-- What changed on a plan by itself, until the owner has seen it. It never blocks anything.
CREATE TABLE asp_plan_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES asp_route_plans(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('removed', 'time', 'unseated', 'staff', 'vehicle')),
  -- The child, staff member or vehicle it is about.
  subject_id uuid NOT NULL,
  subject_name text NOT NULL,
  detail text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_id, kind, subject_id)
);
ALTER TABLE asp_plan_changes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner_full_plan_changes" ON asp_plan_changes FOR ALL
  USING (public.auth_role() = 'owner');

CREATE FUNCTION public.asp_status_name(p_status text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE p_status
    WHEN 'A' THEN 'Absent'
    WHEN 'N' THEN 'Not scheduled'
    WHEN 'D' THEN 'Drop-off only'
    WHEN 'P' THEN 'No school on record'
    WHEN 'E' THEN 'No school on record'
    WHEN 'ED' THEN 'No school on record'
    ELSE 'No longer in the program'
  END;
$$;
REVOKE ALL ON FUNCTION public.asp_status_name(text) FROM PUBLIC, anon, authenticated;

-- Stop order first (numbers, then words, then blank), then as they were.
CREATE OR REPLACE FUNCTION public.resequence_route_stops_internal(p_route_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE asp_route_stops stop SET order_index = ranked.position
  FROM (
    SELECT id, row_number() OVER (
      ORDER BY CASE WHEN trim(stop_order) ~ '^\d+(\.\d+)?$' THEN trim(stop_order)::numeric END,
        NULLIF(lower(trim(stop_order)), ''), order_index, seat_number
    )::integer AS position
    FROM asp_route_stops WHERE route_id = p_route_id
  ) ranked
  WHERE stop.id = ranked.id AND stop.order_index IS DISTINCT FROM ranked.position;
$$;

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
  PERFORM public.asp_lock_day(p_date);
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

  -- A child who is coming after all was not removed.
  DELETE FROM asp_plan_changes change USING asp_route_plan_students plan_student
  WHERE change.plan_id = v_plan.id AND change.kind = 'removed'
    AND plan_student.plan_id = v_plan.id AND plan_student.student_id = change.subject_id
    AND plan_student.attendance_status IN ('P', 'E', 'ED') AND plan_student.school_id IS NOT NULL;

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
    RETURNING stop.student_id, stop.student_name_snapshot
  )
  INSERT INTO asp_plan_changes(plan_id, kind, subject_id, subject_name, detail)
  SELECT v_plan.id, 'removed', unseated.student_id, unseated.student_name_snapshot,
    public.asp_status_name(plan_student.attendance_status)
  FROM unseated LEFT JOIN asp_route_plan_students plan_student
    ON plan_student.plan_id = v_plan.id AND plan_student.student_id = unseated.student_id
  ON CONFLICT (plan_id, kind, subject_id) DO UPDATE SET detail = EXCLUDED.detail;

  INSERT INTO asp_plan_changes(plan_id, kind, subject_id, subject_name, detail)
  SELECT v_plan.id, 'time', stop.student_id, stop.student_name_snapshot,
    COALESCE(to_char(stop.dismissal_time_snapshot, 'FMHH12:MI AM'), 'no time') || ' to '
      || to_char(plan_student.dismissal_time, 'FMHH12:MI AM')
  FROM asp_route_stops stop
  JOIN asp_routes route ON route.id = stop.route_id AND route.status <> 'completed'
  JOIN asp_route_plan_students plan_student
    ON plan_student.plan_id = route.plan_id AND plan_student.student_id = stop.student_id
  WHERE route.plan_id = v_plan.id
    AND plan_student.dismissal_time IS NOT NULL
    AND plan_student.dismissal_time IS DISTINCT FROM stop.dismissal_time_snapshot
  ON CONFLICT (plan_id, kind, subject_id) DO UPDATE SET detail = EXCLUDED.detail;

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

-- Nothing sets this any more.
UPDATE asp_routes SET status = 'draft' WHERE status = 'stale';
