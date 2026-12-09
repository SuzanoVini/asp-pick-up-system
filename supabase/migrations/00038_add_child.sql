-- Adds a child with their schedule and parents in one step: all of it is saved, or none.
CREATE FUNCTION public.asp_add_child(p_student jsonb, p_enrollment jsonb, p_guardians jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student_id uuid;
BEGIN
  PERFORM public.require_rpc_role();
  INSERT INTO asp_students(name, school_id, date_of_birth, home_address, uses_home_drop_off,
    dismissal_time, early_dismissal_time, first_pickup_date, comments_pickup, comments_dropoff,
    status, created_by, updated_by)
  SELECT row.name, row.school_id, row.date_of_birth, row.home_address,
    COALESCE(row.uses_home_drop_off, false), row.dismissal_time, row.early_dismissal_time,
    row.first_pickup_date, row.comments_pickup, row.comments_dropoff, 'active', auth.uid(), auth.uid()
  FROM jsonb_populate_record(NULL::asp_students, p_student) row
  RETURNING id INTO v_student_id;

  INSERT INTO asp_enrollments(student_id, start_date, end_date, contract_days, drop_off_days,
    status, notes, created_by, updated_by)
  SELECT v_student_id, row.start_date, row.end_date, row.contract_days,
    COALESCE(row.drop_off_days, '{}'), 'active', row.notes, auth.uid(), auth.uid()
  FROM jsonb_populate_record(NULL::asp_enrollments, p_enrollment) row;

  INSERT INTO asp_guardians(student_id, name, phone, email, is_primary, created_by, updated_by)
  SELECT v_student_id, row.name, row.phone, row.email, ordinality = 1, auth.uid(), auth.uid()
  FROM jsonb_array_elements(COALESCE(p_guardians, '[]')) WITH ORDINALITY AS item(value, ordinality),
    jsonb_populate_record(NULL::asp_guardians, item.value) row
  WHERE NULLIF(trim(row.name), '') IS NOT NULL;

  PERFORM public.write_rpc_audit('student', v_student_id, 'create',
    jsonb_build_object('student', p_student, 'enrollment', p_enrollment));
  RETURN v_student_id;
END;
$$;
REVOKE ALL ON FUNCTION public.asp_add_child(jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.asp_add_child(jsonb, jsonb, jsonb) TO authenticated;
