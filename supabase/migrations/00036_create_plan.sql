-- Fills a new plan from earlier plans on the same weekday: the trips of the latest one, and each child
-- in the seat they last had. Whoever cannot be placed is left to seat by hand.
CREATE FUNCTION public.asp_carry_over(p_plan_id uuid, p_date date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_source uuid;
BEGIN
  SELECT plan.id INTO v_source FROM asp_route_plans plan
  WHERE plan.plan_date < p_date
    AND extract(isodow FROM plan.plan_date) = extract(isodow FROM p_date)
    AND EXISTS (SELECT 1 FROM asp_routes WHERE plan_id = plan.id)
  ORDER BY plan.plan_date DESC LIMIT 1;
  IF v_source IS NULL THEN RETURN; END IF;

  INSERT INTO asp_routes(date, plan_id, run_number, vehicle_id, vehicle_name_snapshot,
    plate_number_snapshot, trip_label, driver_staff_id, driver_name_snapshot, helper_staff_id,
    helper_name_snapshot, created_by, updated_by)
  SELECT p_date, p_plan_id, row_number() OVER (ORDER BY route.run_number), vehicle.id, vehicle.name,
    vehicle.license_plate, route.trip_label, driver.id, driver.name, helper.id, helper.name,
    auth.uid(), auth.uid()
  FROM asp_routes route
  LEFT JOIN asp_vehicles vehicle ON vehicle.id = route.vehicle_id AND vehicle.is_active
  LEFT JOIN asp_staff driver
    ON driver.id = route.driver_staff_id AND public.asp_staff_works(driver.id, p_date)
  LEFT JOIN asp_staff helper
    ON helper.id = route.helper_staff_id AND public.asp_staff_works(helper.id, p_date)
  WHERE route.plan_id = v_source;

  -- A trip is the same one when it is the same vehicle's first, second or third trip of the day.
  WITH trips AS (
    SELECT id, plan_id, date, vehicle_id,
      row_number() OVER (PARTITION BY plan_id, vehicle_id ORDER BY run_number) AS trip
    FROM asp_routes
    WHERE date <= p_date AND vehicle_id IS NOT NULL AND plan_id IS NOT NULL
      AND extract(isodow FROM date) = extract(isodow FROM p_date)
  ), last_seats AS (
    SELECT DISTINCT ON (stop.student_id)
      stop.student_id, stop.seat_number, stop.stop_order, stop.responsible_staff_id,
      trips.vehicle_id, trips.trip, trips.date
    FROM asp_route_stops stop JOIN trips ON trips.id = stop.route_id
    WHERE trips.date < p_date
    ORDER BY stop.student_id, trips.date DESC
  ), placed AS (
    SELECT DISTINCT ON (target.id, last_seats.seat_number)
      target.id AS route_id, last_seats.*
    FROM last_seats
    JOIN trips target ON target.plan_id = p_plan_id
      AND target.vehicle_id = last_seats.vehicle_id AND target.trip = last_seats.trip
    JOIN asp_vehicles vehicle ON vehicle.id = target.vehicle_id
    JOIN asp_route_plan_students coming
      ON coming.plan_id = p_plan_id AND coming.student_id = last_seats.student_id
    WHERE last_seats.seat_number <= vehicle.kids_seats
      AND coming.attendance_status IN ('P', 'E', 'ED') AND coming.school_id IS NOT NULL
    ORDER BY target.id, last_seats.seat_number, last_seats.date DESC
  )
  INSERT INTO asp_route_stops(route_id, student_id, school_id, seat_number, order_index, stop_order,
    needs_booster, student_name_snapshot, school_name_snapshot, school_address_snapshot,
    dismissal_time_snapshot, responsible_staff_id, responsible_staff_name_snapshot,
    created_by, updated_by)
  SELECT placed.route_id, placed.student_id, coming.school_id, placed.seat_number,
    placed.seat_number, placed.stop_order, coming.needs_booster, coming.student_name_snapshot,
    coming.school_name_snapshot, school.address,
    COALESCE(coming.dismissal_time, school.standard_dismissal_time), staff.id, staff.name,
    auth.uid(), auth.uid()
  FROM placed
  JOIN asp_route_plan_students coming
    ON coming.plan_id = p_plan_id AND coming.student_id = placed.student_id
  JOIN asp_schools school ON school.id = coming.school_id
  LEFT JOIN asp_staff staff
    ON staff.id = placed.responsible_staff_id AND public.asp_staff_works(staff.id, p_date);

  PERFORM public.resequence_route_stops_internal(id), public.asp_prefill_driver(id)
  FROM asp_routes WHERE plan_id = p_plan_id;

  INSERT INTO asp_plan_changes(plan_id, kind, subject_id, subject_name, detail)
  SELECT p_plan_id, 'removed', stop.student_id, stop.student_name_snapshot,
    public.asp_status_name(today.attendance_status)
  FROM asp_route_stops stop JOIN asp_routes route ON route.id = stop.route_id
  LEFT JOIN asp_route_plan_students today
    ON today.plan_id = p_plan_id AND today.student_id = stop.student_id
  WHERE route.plan_id = v_source
    AND NOT COALESCE(today.attendance_status IN ('P', 'E', 'ED') AND today.school_id IS NOT NULL, false)
  ON CONFLICT DO NOTHING;

  INSERT INTO asp_plan_changes(plan_id, kind, subject_id, subject_name, detail)
  SELECT DISTINCT p_plan_id, 'vehicle', vehicle.id, vehicle.name, 'Not in use, so its trip has none'
  FROM asp_routes route JOIN asp_vehicles vehicle ON vehicle.id = route.vehicle_id
  WHERE route.plan_id = v_source AND NOT vehicle.is_active
  ON CONFLICT DO NOTHING;

  INSERT INTO asp_plan_changes(plan_id, kind, subject_id, subject_name, detail)
  SELECT p_plan_id, 'staff', staff.id, staff.name, 'Not working, so left blank'
  FROM asp_staff staff
  WHERE NOT public.asp_staff_works(staff.id, p_date) AND EXISTS (
    SELECT 1 FROM asp_routes route LEFT JOIN asp_route_stops stop ON stop.route_id = route.id
    WHERE route.plan_id = v_source
      AND staff.id IN (route.driver_staff_id, route.helper_staff_id, stop.responsible_staff_id)
  )
  ON CONFLICT DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.asp_carry_over(uuid, date) FROM PUBLIC, anon, authenticated;

-- Starts a day's plan from its calculated attendance. Does nothing if the plan already exists.
CREATE FUNCTION public.asp_create_plan(p_date date, p_rows jsonb, p_copy_last_week boolean)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan_id uuid;
BEGIN
  PERFORM public.require_rpc_role();
  IF p_date < public.asp_today() THEN RAISE EXCEPTION 'That day is over'; END IF;
  IF extract(isodow FROM p_date) > 5 THEN RAISE EXCEPTION 'There are no pickups on weekends'; END IF;
  PERFORM public.asp_lock_day(p_date);
  SELECT id INTO v_plan_id FROM asp_route_plans WHERE plan_date = p_date;
  IF FOUND THEN RETURN v_plan_id; END IF;

  INSERT INTO asp_route_plans(plan_date, generated_by, created_by, updated_by)
  VALUES (p_date, auth.uid(), auth.uid(), auth.uid()) RETURNING id INTO v_plan_id;
  PERFORM public.asp_save_attendance(p_date, p_rows);
  IF p_copy_last_week THEN PERFORM public.asp_carry_over(v_plan_id, p_date); END IF;

  INSERT INTO asp_routes(date, plan_id, run_number, vehicle_id, vehicle_name_snapshot,
    plate_number_snapshot, driver_staff_id, driver_name_snapshot, helper_staff_id,
    helper_name_snapshot, created_by, updated_by)
  SELECT p_date, v_plan_id,
    (SELECT COUNT(*) FROM asp_routes WHERE plan_id = v_plan_id)
      + row_number() OVER (ORDER BY vehicle.sort_order, vehicle.name),
    vehicle.id, vehicle.name, vehicle.license_plate, driver.id, driver.name, helper.id, helper.name,
    auth.uid(), auth.uid()
  FROM asp_vehicles vehicle
  LEFT JOIN asp_staff driver
    ON driver.id = vehicle.default_driver_id AND public.asp_staff_works(driver.id, p_date)
  LEFT JOIN asp_staff helper
    ON helper.id = vehicle.default_helper_id AND public.asp_staff_works(helper.id, p_date)
  WHERE vehicle.is_active AND vehicle.is_automatic AND NOT EXISTS (
    SELECT 1 FROM asp_routes WHERE plan_id = v_plan_id AND vehicle_id = vehicle.id
  );
  PERFORM public.write_rpc_audit('route_plan', v_plan_id, 'create',
    jsonb_build_object('date', p_date, 'copied_last_week', p_copy_last_week));
  RETURN v_plan_id;
END;
$$;
REVOKE ALL ON FUNCTION public.asp_create_plan(date, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.asp_create_plan(date, jsonb, boolean) TO authenticated;

-- A stopgap that asp_create_plan replaces. Never released.
DROP FUNCTION public.asp_sync_plan(date);
