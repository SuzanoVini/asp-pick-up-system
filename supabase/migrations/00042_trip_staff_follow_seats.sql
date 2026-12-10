-- A trip's driver and helper follow its seats. After every change to the seats, the driver is the
-- person responsible for the first seat whose responsible person works that day, and the helper is
-- the next such person after them. With nobody responsible, staff the previous version of the app
-- set for that vehicle and day stand in, then the vehicle's default staff, and otherwise the place
-- is blank. Someone chosen by hand stays until "Automatic" is chosen.

ALTER TABLE asp_routes
  ADD COLUMN driver_is_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN helper_is_manual boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN asp_routes.driver_is_manual IS 'Chosen by hand, so seat changes leave it alone.';
COMMENT ON COLUMN asp_routes.helper_is_manual IS 'Chosen by hand, so seat changes leave it alone.';

-- Staff already chosen by hand on a trip from today on stay chosen: the last choice in the log for
-- that trip and role is the one it still has.
UPDATE asp_routes route SET
  driver_is_manual = route.driver_staff_id IS NOT NULL AND COALESCE(route.driver_staff_id::text = (
    SELECT event.changes->>'staff_id' FROM asp_audit_events event
    WHERE event.entity_type = 'route' AND event.entity_id = route.id
      AND event.changes->>'role' = 'driver'
    ORDER BY event.performed_at DESC LIMIT 1), false),
  helper_is_manual = route.helper_staff_id IS NOT NULL AND COALESCE(route.helper_staff_id::text = (
    SELECT event.changes->>'staff_id' FROM asp_audit_events event
    WHERE event.entity_type = 'route' AND event.entity_id = route.id
      AND event.changes->>'role' = 'helper'
    ORDER BY event.performed_at DESC LIMIT 1), false)
WHERE route.date >= public.asp_today();

CREATE OR REPLACE FUNCTION public.asp_prefill_driver(p_route_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
    ORDER BY stop.seat_number LIMIT 1;
    IF v_driver IS NULL THEN
      SELECT assignment.staff_id INTO v_driver FROM asp_staff_assignments assignment
      WHERE assignment.date = v_route.date AND assignment.vehicle_id = v_route.vehicle_id
        AND assignment.role = 'driver'
        AND public.asp_staff_works(assignment.staff_id, v_route.date);
    END IF;
    IF v_driver IS NULL THEN
      SELECT vehicle.default_driver_id INTO v_driver FROM asp_vehicles vehicle
      WHERE vehicle.id = v_route.vehicle_id
        AND public.asp_staff_works(vehicle.default_driver_id, v_route.date);
    END IF;
  END IF;

  IF v_route.helper_is_manual THEN
    v_helper := v_route.helper_staff_id;
  ELSE
    SELECT stop.responsible_staff_id INTO v_helper FROM asp_route_stops stop
    WHERE stop.route_id = p_route_id AND stop.responsible_staff_id IS NOT NULL
      AND stop.responsible_staff_id IS DISTINCT FROM v_driver
      AND public.asp_staff_works(stop.responsible_staff_id, v_route.date)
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
        AND public.asp_staff_works(vehicle.default_helper_id, v_route.date);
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
REVOKE ALL ON FUNCTION public.asp_prefill_driver(uuid) FROM PUBLIC, anon, authenticated;

-- Runs once the change is complete, so a trip is worked out from its final seats, not halfway
-- through a reshuffle.
CREATE FUNCTION public.asp_trip_staff_follow_seats()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM public.asp_prefill_driver(OLD.route_id);
  END IF;
  IF TG_OP <> 'DELETE' AND (TG_OP = 'INSERT' OR NEW.route_id IS DISTINCT FROM OLD.route_id) THEN
    PERFORM public.asp_prefill_driver(NEW.route_id);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.asp_trip_staff_follow_seats() FROM PUBLIC, anon, authenticated;

CREATE CONSTRAINT TRIGGER trip_staff_follow_seats
  AFTER INSERT OR UPDATE OR DELETE ON asp_route_stops
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.asp_trip_staff_follow_seats();

-- Staff the previous version of the app sets for a vehicle and day stand in through the rules
-- above, so a choice made by hand is never replaced.
CREATE OR REPLACE FUNCTION public.asp_copy_vehicle_staff()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row asp_staff_assignments%ROWTYPE := COALESCE(NEW, OLD);
  v_route_id uuid;
BEGIN
  FOR v_route_id IN
    SELECT id FROM asp_routes
    WHERE date = v_row.date AND vehicle_id = v_row.vehicle_id AND status <> 'completed'
  LOOP
    PERFORM public.asp_prefill_driver(v_route_id);
  END LOOP;
  RETURN NULL;
END;
$$;

-- Worked out once the change is complete, after the previous version's functions have written
-- their own names onto the trips, so the trip ends up with the right person and name.
DROP TRIGGER copy_vehicle_staff ON asp_staff_assignments;
CREATE CONSTRAINT TRIGGER copy_vehicle_staff
  AFTER INSERT OR UPDATE OR DELETE ON asp_staff_assignments
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.asp_copy_vehicle_staff();

-- A different vehicle brings its own default staff.
CREATE FUNCTION public.asp_trip_staff_follow_vehicle()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.asp_prefill_driver(NEW.id);
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.asp_trip_staff_follow_vehicle() FROM PUBLIC, anon, authenticated;

CREATE CONSTRAINT TRIGGER trip_staff_follow_vehicle
  AFTER UPDATE OF vehicle_id ON asp_routes
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.asp_trip_staff_follow_vehicle();

-- Choosing someone by hand keeps them; choosing nobody hands the place back to the seats.
CREATE OR REPLACE FUNCTION public.asp_set_trip_staff(p_route_id uuid, p_role text, p_staff_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
  SELECT name INTO v_name FROM asp_staff WHERE id = p_staff_id;
  IF p_role = 'driver' THEN
    UPDATE asp_routes SET driver_staff_id = p_staff_id, driver_name_snapshot = v_name,
      driver_is_manual = p_staff_id IS NOT NULL, updated_by = auth.uid() WHERE id = p_route_id;
  ELSE
    UPDATE asp_routes SET helper_staff_id = p_staff_id, helper_name_snapshot = v_name,
      helper_is_manual = p_staff_id IS NOT NULL, updated_by = auth.uid() WHERE id = p_route_id;
  END IF;
  PERFORM public.asp_prefill_driver(p_route_id);
  PERFORM public.write_rpc_audit('route', p_route_id, 'update',
    jsonb_build_object('role', p_role, 'staff_id', p_staff_id));
END;
$$;

-- A new day copies last week's trips: someone chosen by hand then stays chosen. (Otherwise
-- unchanged from 00036.)
CREATE OR REPLACE FUNCTION public.asp_carry_over(p_plan_id uuid, p_date date)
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
    helper_name_snapshot, driver_is_manual, helper_is_manual, created_by, updated_by)
  SELECT p_date, p_plan_id, row_number() OVER (ORDER BY route.run_number), vehicle.id, vehicle.name,
    vehicle.license_plate, route.trip_label, driver.id, driver.name, helper.id, helper.name,
    route.driver_is_manual AND driver.id IS NOT NULL, route.helper_is_manual AND helper.id IS NOT NULL,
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

-- Bring trips from today on in line with their seats now.
DO $$
DECLARE
  v_route_id uuid;
BEGIN
  FOR v_route_id IN SELECT id FROM asp_routes WHERE date >= public.asp_today() LOOP
    PERFORM public.asp_prefill_driver(v_route_id);
  END LOOP;
END;
$$;
