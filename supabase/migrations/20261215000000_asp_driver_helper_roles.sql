-- A driver can also be a helper; someone who is only a helper cannot drive.

CREATE OR REPLACE FUNCTION public.asp_can_fill(p_staff_id uuid, p_role text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM asp_staff
    WHERE id = p_staff_id AND capabilities && CASE p_role
      WHEN 'driver' THEN ARRAY['driver']
      WHEN 'helper' THEN ARRAY['helper', 'driver']
    END
  );
$$;

-- Used only inside other functions, never called directly.
REVOKE ALL ON FUNCTION public.asp_can_fill(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT ALL ON FUNCTION public.asp_can_fill(uuid, text) TO service_role;

CREATE OR REPLACE FUNCTION "public"."asp_prefill_driver"("p_route_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_route asp_routes%ROWTYPE;
  v_driver uuid;
  v_helper uuid;
BEGIN
  -- Locked, so two changes to the same trip work it out one after the other.
  SELECT * INTO v_route FROM asp_routes WHERE id = p_route_id FOR UPDATE;
  -- Past days and finished trips stay as they were.
  IF NOT FOUND OR v_route.date < public.asp_today() OR v_route.status = 'completed' THEN
    RETURN;
  END IF;

  IF v_route.driver_is_manual THEN
    v_driver := v_route.driver_staff_id;
  ELSE
    SELECT stop.responsible_staff_id INTO v_driver FROM asp_route_stops stop
    WHERE stop.route_id = p_route_id AND stop.responsible_staff_id IS NOT NULL
      AND public.asp_staff_works(stop.responsible_staff_id, v_route.date)
      AND public.asp_can_fill(stop.responsible_staff_id, 'driver')
    ORDER BY stop.seat_number LIMIT 1;
    IF v_driver IS NULL THEN
      SELECT assignment.staff_id INTO v_driver FROM asp_staff_assignments assignment
      WHERE assignment.date = v_route.date AND assignment.vehicle_id = v_route.vehicle_id
        AND assignment.role = 'driver'
        AND public.asp_staff_works(assignment.staff_id, v_route.date)
        AND public.asp_can_fill(assignment.staff_id, 'driver');
    END IF;
    IF v_driver IS NULL THEN
      SELECT vehicle.default_driver_id INTO v_driver FROM asp_vehicles vehicle
      WHERE vehicle.id = v_route.vehicle_id
        AND public.asp_staff_works(vehicle.default_driver_id, v_route.date)
        AND public.asp_can_fill(vehicle.default_driver_id, 'driver');
    END IF;
  END IF;

  IF v_route.helper_is_manual THEN
    v_helper := v_route.helper_staff_id;
  ELSE
    SELECT stop.responsible_staff_id INTO v_helper FROM asp_route_stops stop
    WHERE stop.route_id = p_route_id AND stop.responsible_staff_id IS NOT NULL
      AND stop.responsible_staff_id IS DISTINCT FROM v_driver
      AND public.asp_staff_works(stop.responsible_staff_id, v_route.date)
      AND public.asp_can_fill(stop.responsible_staff_id, 'helper')
    -- Seats after the driver's first one come first, then those before it.
    ORDER BY stop.seat_number <= COALESCE((SELECT MIN(seat_number) FROM asp_route_stops
        WHERE route_id = p_route_id AND responsible_staff_id = v_driver), 0),
      stop.seat_number
    LIMIT 1;
    IF v_helper IS NULL THEN
      SELECT assignment.staff_id INTO v_helper FROM asp_staff_assignments assignment
      WHERE assignment.date = v_route.date AND assignment.vehicle_id = v_route.vehicle_id
        AND assignment.role = 'helper'
        AND assignment.staff_id IS DISTINCT FROM v_driver
        AND public.asp_staff_works(assignment.staff_id, v_route.date);
    END IF;
    IF v_helper IS NULL THEN
      SELECT vehicle.default_helper_id INTO v_helper FROM asp_vehicles vehicle
      WHERE vehicle.id = v_route.vehicle_id
        AND vehicle.default_helper_id IS DISTINCT FROM v_driver
        AND public.asp_staff_works(vehicle.default_helper_id, v_route.date)
        AND public.asp_can_fill(vehicle.default_helper_id, 'helper');
    END IF;
  END IF;

  IF v_driver IS DISTINCT FROM v_route.driver_staff_id
     OR v_helper IS DISTINCT FROM v_route.helper_staff_id
     OR v_route.driver_name_snapshot IS DISTINCT FROM (SELECT name FROM asp_staff WHERE id = v_driver)
     OR v_route.helper_name_snapshot IS DISTINCT FROM (SELECT name FROM asp_staff WHERE id = v_helper)
  THEN
    UPDATE asp_routes SET
      driver_staff_id = v_driver,
      driver_name_snapshot = (SELECT name FROM asp_staff WHERE id = v_driver),
      helper_staff_id = v_helper,
      helper_name_snapshot = (SELECT name FROM asp_staff WHERE id = v_helper)
    WHERE id = p_route_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."asp_set_trip_staff"("p_route_id" "uuid", "p_role" "text", "p_staff_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_route asp_routes%ROWTYPE;
  v_name text;
BEGIN
  v_route := public.asp_edit_trip(p_route_id);
  IF p_role IS NULL OR p_role NOT IN ('driver', 'helper') THEN
    RAISE EXCEPTION 'Invalid staff role';
  END IF;
  IF p_staff_id IS NOT NULL AND NOT public.asp_staff_works(p_staff_id, v_route.date) THEN
    RAISE EXCEPTION 'That person is not working on this date';
  END IF;
  IF p_staff_id IS NOT NULL AND NOT public.asp_can_fill(p_staff_id, p_role) THEN
    RAISE EXCEPTION 'Only a driver can drive';
  END IF;
  SELECT name INTO v_name FROM asp_staff WHERE id = p_staff_id;
  IF p_role = 'driver' THEN
    UPDATE asp_routes SET driver_staff_id = p_staff_id, driver_name_snapshot = v_name,
      driver_is_manual = p_staff_id IS NOT NULL, updated_by = auth.uid() WHERE id = p_route_id;
  ELSE
    UPDATE asp_routes SET helper_staff_id = p_staff_id, helper_name_snapshot = v_name,
      helper_is_manual = p_staff_id IS NOT NULL, updated_by = auth.uid() WHERE id = p_route_id;
  END IF;
  PERFORM public.asp_prefill_driver(p_route_id);
  PERFORM public.asp_write_rpc_audit('route', p_route_id, 'update',
    jsonb_build_object('role', p_role, 'staff_id', p_staff_id));
END;
$$;

CREATE OR REPLACE FUNCTION "public"."asp_validate_staff_assignment"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  -- Staff must be active
  IF NOT EXISTS (
    SELECT 1 FROM asp_staff WHERE id = NEW.staff_id AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Staff member is not active';
  END IF;

  -- Staff must be available on this date
  IF NOT EXISTS (
    SELECT 1 FROM asp_staff_availability
    WHERE staff_id = NEW.staff_id AND date = NEW.date AND is_available = true
  ) THEN
    RAISE EXCEPTION 'Staff member is not available on this date';
  END IF;

  -- A driver can also help; a helper cannot drive
  -- As asp_can_fill, which runs only inside other functions; a trigger runs as the caller.
  IF NOT EXISTS (
    SELECT 1 FROM asp_staff
    WHERE id = NEW.staff_id
      AND capabilities && CASE NEW.role WHEN 'driver' THEN ARRAY['driver'] ELSE ARRAY['helper', 'driver'] END
  ) THEN
    RAISE EXCEPTION 'Staff member does not have the % capability', NEW.role;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."asp_create_plan"("p_date" "date", "p_rows" "jsonb", "p_copy_last_week" boolean) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_plan_id uuid;
BEGIN
  PERFORM public.asp_require_rpc_role();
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
    AND public.asp_can_fill(driver.id, 'driver')
  LEFT JOIN asp_staff helper
    ON helper.id = vehicle.default_helper_id AND public.asp_staff_works(helper.id, p_date)
    AND public.asp_can_fill(helper.id, 'helper')
  WHERE vehicle.is_active AND vehicle.is_automatic AND NOT EXISTS (
    SELECT 1 FROM asp_routes WHERE plan_id = v_plan_id AND vehicle_id = vehicle.id
  );
  PERFORM public.asp_write_rpc_audit('route_plan', v_plan_id, 'create',
    jsonb_build_object('date', p_date, 'copied_last_week', p_copy_last_week));
  RETURN v_plan_id;
END;
$$;
