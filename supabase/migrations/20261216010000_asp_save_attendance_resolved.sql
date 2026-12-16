-- The calculated status is always what gets resolved, even where the day overrules what was set by
-- hand (an extra pick-up cancelled by a closure, or a status the day no longer allows). The guard
-- against an out-of-date calculation now compares the hand-set status the app saw (manual_status)
-- with the saved one, instead of the resolved status.

CREATE OR REPLACE FUNCTION "public"."asp_save_attendance"("p_date" "date", "p_rows" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  PERFORM public.asp_require_rpc_role();
  PERFORM public.asp_lock_day(p_date);
  INSERT INTO asp_daily_attendance AS saved (
    student_id, date, status, original_status, effective_dismissal_time, applied_rule_ids,
    resolved_status, resolved_dismissal_time, needs_booster, created_by, updated_by
  )
  SELECT row.student_id, p_date, row.status, row.status, row.dismissal_time, row.applied_rule_ids,
    row.status, row.dismissal_time, row.needs_booster, auth.uid(), auth.uid()
  FROM jsonb_to_recordset(p_rows) AS row(
    student_id uuid, status text, dismissal_time time, needs_booster boolean, applied_rule_ids uuid[],
    is_manual boolean, manual_status text, manual_time time, is_outside_program boolean
  )
  LEFT JOIN asp_daily_attendance current
    ON current.student_id = row.student_id AND current.date = p_date
  -- Skip a row calculated before someone set or cleared this child's status by hand.
  WHERE current.id IS NULL OR row.is_outside_program OR (
    row.is_manual = current.is_manual_override
    AND (NOT row.is_manual OR (COALESCE(row.manual_status, row.status) = current.status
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

  PERFORM public.asp_sync_draft_route_plan_from_attendance(p_date);
END;
$$;
