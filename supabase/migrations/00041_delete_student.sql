-- Deletes a child and everything about them: guardians, enrollments and attendance (these follow by
-- cascade), the calendar rules made only for them, and their seats on every route, past and future.
-- Saved PDFs are kept as they were printed. Keeping a child's history is what "former student" is for.
CREATE FUNCTION public.asp_delete_student(p_student_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_date date;
  v_route_id uuid;
  v_routes uuid[];
  v_plans uuid[];
BEGIN
  PERFORM public.require_rpc_role(false);

  -- Every day the child appears on, locked in date order like any other change to a day. The days
  -- come first and the child after, the order attendance sync takes them in, so the two cannot
  -- wait on each other.
  FOR v_date IN
    SELECT DISTINCT day FROM (
      SELECT route.date AS day FROM asp_route_stops stop
      JOIN asp_routes route ON route.id = stop.route_id WHERE stop.student_id = p_student_id
      UNION
      SELECT plan.plan_date FROM asp_route_plan_students entry
      JOIN asp_route_plans plan ON plan.id = entry.plan_id WHERE entry.student_id = p_student_id
    ) days ORDER BY day
  LOOP
    PERFORM public.asp_lock_day(v_date);
  END LOOP;
  PERFORM 1 FROM asp_students WHERE id = p_student_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That child no longer exists';
  END IF;

  -- The log keeps only that a child was deleted, not who.
  PERFORM public.write_rpc_audit('student', p_student_id, 'delete', '{}'::jsonb);

  v_routes := ARRAY(SELECT DISTINCT route_id FROM asp_route_stops WHERE student_id = p_student_id);
  v_plans := ARRAY(SELECT DISTINCT plan_id FROM asp_route_plan_students WHERE student_id = p_student_id);
  DELETE FROM asp_route_stops WHERE student_id = p_student_id;
  DELETE FROM asp_route_plan_students WHERE student_id = p_student_id;
  -- Notices about the child, which carry their name.
  DELETE FROM asp_plan_changes WHERE subject_id = p_student_id;
  DELETE FROM asp_calendar_rules WHERE target_student_id = p_student_id;
  UPDATE asp_sync_events SET student_id = NULL WHERE student_id = p_student_id;
  DELETE FROM asp_students WHERE id = p_student_id;

  -- Tidy each trip the way removing a child by hand does; the seat itself is left empty.
  FOREACH v_route_id IN ARRAY v_routes LOOP
    PERFORM public.resequence_route_stops_internal(v_route_id);
  END LOOP;

  -- Each plan's totals, counted again without the child, as attendance sync counts them.
  UPDATE asp_route_plans plan SET
    present_count = counts.present_count,
    routable_count = counts.routable_count,
    drop_off_count = counts.drop_off_count,
    absent_count = counts.absent_count,
    school_count = counts.school_count,
    updated_by = auth.uid()
  FROM (
    SELECT plan_ids.id,
      COUNT(student.id) FILTER (WHERE student.is_present)::integer AS present_count,
      COUNT(student.id) FILTER (WHERE student.is_present AND student.school_id IS NOT NULL)::integer
        AS routable_count,
      COUNT(student.id) FILTER (WHERE student.attendance_status = 'D')::integer AS drop_off_count,
      COUNT(student.id) FILTER (WHERE student.attendance_status = 'A')::integer AS absent_count,
      COUNT(DISTINCT student.school_id) FILTER (WHERE student.is_present)::integer AS school_count
    FROM unnest(v_plans) AS plan_ids(id)
    LEFT JOIN (
      SELECT *, attendance_status IN ('P', 'E', 'ED') AS is_present FROM asp_route_plan_students
    ) student ON student.plan_id = plan_ids.id
    GROUP BY plan_ids.id
  ) counts
  WHERE plan.id = counts.id;
END;
$$;

REVOKE ALL ON FUNCTION public.asp_delete_student(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.asp_delete_student(uuid) TO authenticated;
