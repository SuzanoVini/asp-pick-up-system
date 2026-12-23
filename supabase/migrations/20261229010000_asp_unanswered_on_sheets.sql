-- On a new year's first sheets, a child whose family hasn't answered is not one who left the program.
DO $patch$
DECLARE
  v_old text := 'public.asp_status_name(today.attendance_status)';
  v_body text := pg_get_functiondef('public.asp_carry_over'::regproc);
BEGIN
  IF position(v_old IN v_body) = 0 THEN RAISE EXCEPTION 'asp_carry_over has changed'; END IF;
  EXECUTE replace(v_body, v_old, $new$CASE WHEN today.student_id IS NULL AND EXISTS (
      SELECT 1 FROM asp_enrollments enrollment WHERE enrollment.student_id = stop.student_id
        AND enrollment.status = 'pending' AND p_date BETWEEN enrollment.start_date AND enrollment.end_date)
      THEN 'No answer yet' ELSE public.asp_status_name(today.attendance_status) END$new$);
END;
$patch$;
