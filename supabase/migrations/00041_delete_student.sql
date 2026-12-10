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
  v_name text;
BEGIN
  PERFORM public.require_rpc_role(false);
  SELECT name INTO v_name FROM asp_students WHERE id = p_student_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That child no longer exists';
  END IF;

  -- Every day the child appears on, locked in date order like any other change to a day.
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

  -- The log keeps only that a child was deleted, not who.
  PERFORM public.write_rpc_audit('student', p_student_id, 'delete', '{}'::jsonb);

  v_routes := ARRAY(SELECT DISTINCT route_id FROM asp_route_stops WHERE student_id = p_student_id);
  DELETE FROM asp_route_stops WHERE student_id = p_student_id;
  DELETE FROM asp_route_plan_students WHERE student_id = p_student_id;
  DELETE FROM asp_calendar_rules WHERE target_student_id = p_student_id;
  UPDATE asp_sync_events SET student_id = NULL WHERE student_id = p_student_id;
  DELETE FROM asp_students WHERE id = p_student_id;

  -- Tidy each trip the way removing a child by hand does; the seat itself is left empty.
  FOREACH v_route_id IN ARRAY v_routes LOOP
    PERFORM public.resequence_route_stops_internal(v_route_id);
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.asp_delete_student(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.asp_delete_student(uuid) TO authenticated;
