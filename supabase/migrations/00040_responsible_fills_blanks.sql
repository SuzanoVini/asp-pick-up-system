-- Choosing who is responsible for a child still fills in the rest of that school's children on the
-- trip, but only those who have nobody yet. A choice made for another child of the same school is
-- kept, so a large school can be split between two staff.
CREATE OR REPLACE FUNCTION public.asp_set_responsible(p_stop_id uuid, p_staff_id uuid, p_whole_school boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stop asp_route_stops%ROWTYPE;
  v_route asp_routes%ROWTYPE;
BEGIN
  SELECT * INTO v_stop FROM asp_route_stops WHERE id = p_stop_id;
  v_route := public.asp_edit_trip(v_stop.route_id);
  IF p_staff_id IS NOT NULL AND NOT public.asp_staff_works(p_staff_id, v_route.date) THEN
    RAISE EXCEPTION 'That person is not working on this date';
  END IF;
  UPDATE asp_route_stops SET responsible_staff_id = p_staff_id,
    responsible_staff_name_snapshot = (SELECT name FROM asp_staff WHERE id = p_staff_id),
    updated_by = auth.uid()
  WHERE route_id = v_stop.route_id
    AND (id = p_stop_id
      OR (p_whole_school AND school_id = v_stop.school_id AND responsible_staff_id IS NULL));
  PERFORM public.asp_prefill_driver(v_stop.route_id);
  PERFORM public.write_rpc_audit('route_stop', p_stop_id, 'update',
    jsonb_build_object('responsible_staff_id', p_staff_id, 'whole_school', p_whole_school));
END;
$$;
