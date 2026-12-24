-- The gym app asks what a cancellation meant only for a child in the After School Program: Zen Planner
-- can't say whether they left the gym or only the program. Anyone else has left the gym.
DO $patch$
DECLARE
  v_old text := 'c.details_done_at IS NULL AND c.undone_on IS NULL AND c.source = ''cron''';
  v_body text := pg_get_functiondef('public.cancellation_alerts'::regproc);
BEGIN
  IF position(v_old IN v_body) = 0 THEN RAISE EXCEPTION 'cancellation_alerts has changed'; END IF;
  EXECUTE replace(v_body, v_old, v_old || $new$
        AND EXISTS (SELECT 1 FROM public.asp_students student
          JOIN public.asp_enrollments enrollment ON enrollment.student_id = student.id
          LEFT JOIN public.members member ON member.id = student.member_id
          WHERE enrollment.status = 'active' AND enrollment.end_date >= c.date
            AND (student.name_normalized = c.name_normalized OR member.zp_person_id = c.zp_person_id))$new$);
END;
$patch$;
