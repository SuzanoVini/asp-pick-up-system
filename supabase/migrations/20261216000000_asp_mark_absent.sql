-- Marks children absent for a span of days in one transaction: the absence rule, and any status set
-- by hand on those days handed back to automatic (a status set by hand outranks every rule).

CREATE OR REPLACE FUNCTION public.asp_mark_absent(p_student_ids uuid[], p_start_date date, p_end_date date)
    RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM public.asp_require_rpc_role();
  IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date < p_start_date THEN
    RAISE EXCEPTION 'The last day is before the first';
  END IF;
  INSERT INTO asp_calendar_rules(rule_type, target_type, target_student_id, target_name,
    start_date, end_date, description, created_by, updated_by)
  SELECT 'Student Temporary Absence', 'student', student.id, student.name,
    p_start_date, p_end_date, 'Marked absent', auth.uid(), auth.uid()
  FROM asp_students student WHERE student.id = ANY(p_student_ids);
  UPDATE asp_daily_attendance SET is_manual_override = false, effective_dismissal_time = NULL,
    modified_by = 'system', updated_by = auth.uid()
  WHERE student_id = ANY(p_student_ids) AND date BETWEEN p_start_date AND p_end_date
    AND is_manual_override;
END;
$$;

REVOKE ALL ON FUNCTION public.asp_mark_absent(uuid[], date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asp_mark_absent(uuid[], date, date) TO authenticated, service_role;
