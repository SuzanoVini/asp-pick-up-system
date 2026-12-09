-- A trip never holds more children than its vehicle seats. Seats are numbered from 1 and unique on a
-- trip, so checking the highest one checks the count too. Deferred, because a swap passes through
-- temporary seat numbers. The check needs only this trip and its vehicle, so it takes no day lock:
-- taking one at commit, after row locks, could deadlock with an edit that locked the day first.
CREATE FUNCTION public.asp_check_trip_fits(p_route_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_route asp_routes%ROWTYPE;
  v_seats integer;
  v_highest integer;
BEGIN
  SELECT * INTO v_route FROM asp_routes WHERE id = p_route_id;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT MAX(seat_number) INTO v_highest FROM asp_route_stops WHERE route_id = p_route_id;
  IF v_highest IS NULL THEN RETURN; END IF;
  IF v_route.vehicle_id IS NULL THEN
    RAISE EXCEPTION 'Choose a vehicle before seating children';
  END IF;
  SELECT kids_seats INTO v_seats FROM asp_vehicles WHERE id = v_route.vehicle_id FOR SHARE;
  IF v_highest > v_seats THEN
    RAISE EXCEPTION '% has only % seats for children', v_route.vehicle_name_snapshot, v_seats;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.asp_check_trip_fits(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.asp_stop_fits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.asp_check_trip_fits(NEW.route_id);
  RETURN NULL;
END;
$$;

CREATE FUNCTION public.asp_trip_fits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.asp_check_trip_fits(NEW.id);
  RETURN NULL;
END;
$$;

CREATE FUNCTION public.asp_vehicle_fits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_date date;
BEGIN
  SELECT MIN(route.date) INTO v_date
  FROM asp_routes route JOIN asp_route_stops stop ON stop.route_id = route.id
  WHERE route.vehicle_id = NEW.id AND route.date >= public.asp_today()
    AND stop.seat_number > NEW.kids_seats;
  IF v_date IS NOT NULL THEN
    RAISE EXCEPTION 'On %, % has a child in a seat above number %. Move them first.',
      to_char(v_date, 'FMMonth FMDD'), NEW.name, NEW.kids_seats;
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER stop_fits
  AFTER INSERT OR UPDATE OF route_id, seat_number ON asp_route_stops
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.asp_stop_fits();
CREATE CONSTRAINT TRIGGER trip_fits
  AFTER UPDATE OF vehicle_id ON asp_routes
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.asp_trip_fits();
CREATE TRIGGER vehicle_fits
  AFTER UPDATE OF kids_seats ON asp_vehicles
  FOR EACH ROW EXECUTE FUNCTION public.asp_vehicle_fits();

-- The first empty seat on a trip, or null when it is full or has no vehicle.
CREATE FUNCTION public.asp_free_seat(p_route_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT MIN(seat)
  FROM asp_routes route
  JOIN asp_vehicles vehicle ON vehicle.id = route.vehicle_id,
  generate_series(1, vehicle.kids_seats) seat
  WHERE route.id = p_route_id AND NOT EXISTS (
    SELECT 1 FROM asp_route_stops stop WHERE stop.route_id = route.id AND stop.seat_number = seat
  );
$$;
REVOKE ALL ON FUNCTION public.asp_free_seat(uuid) FROM PUBLIC, anon, authenticated;

-- A chosen seat may be taken: whoever is there goes back to the list of children to seat.
CREATE OR REPLACE FUNCTION public.assign_route_student(
  p_route_id uuid,
  p_student_id uuid,
  p_responsible_staff_id uuid,
  p_seat_number integer DEFAULT NULL
)
RETURNS asp_route_stops
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_route asp_routes%ROWTYPE;
  v_student asp_route_plan_students%ROWTYPE;
  v_stop asp_route_stops%ROWTYPE;
  v_bumped_stop_id uuid;
  v_seat integer;
BEGIN
  v_route := public.asp_edit_trip(p_route_id);
  IF p_seat_number < 1 THEN
    RAISE EXCEPTION 'Seat number must be a positive integer';
  END IF;
  SELECT * INTO v_student FROM asp_route_plan_students
  WHERE plan_id = v_route.plan_id AND student_id = p_student_id;
  IF NOT FOUND OR v_student.attendance_status NOT IN ('P', 'E', 'ED') OR v_student.school_id IS NULL THEN
    RAISE EXCEPTION 'Student is not routable';
  END IF;
  IF EXISTS (
    SELECT 1 FROM asp_route_stops stop JOIN asp_routes route ON route.id = stop.route_id
    WHERE route.plan_id = v_route.plan_id AND stop.student_id = p_student_id
  ) THEN RAISE EXCEPTION 'Student is already assigned'; END IF;
  IF p_responsible_staff_id IS NOT NULL
     AND NOT public.asp_staff_works(p_responsible_staff_id, v_route.date) THEN
    RAISE EXCEPTION 'That person is not working on this date';
  END IF;
  IF v_route.vehicle_id IS NULL THEN
    RAISE EXCEPTION 'Choose a vehicle before seating children';
  END IF;

  v_seat := COALESCE(p_seat_number, public.asp_free_seat(p_route_id));
  IF v_seat IS NULL THEN RAISE EXCEPTION 'No free seats on this trip'; END IF;
  DELETE FROM asp_route_stops WHERE route_id = v_route.id AND seat_number = v_seat
  RETURNING id INTO v_bumped_stop_id;
  IF v_bumped_stop_id IS NOT NULL THEN
    PERFORM public.write_rpc_audit('route_stop', v_bumped_stop_id, 'delete',
      jsonb_build_object('route_id', v_route.id, 'seat_number', v_seat, 'bumped_for_student_id', p_student_id));
  END IF;

  INSERT INTO asp_route_stops(
    route_id, student_id, school_id, seat_number, order_index, stop_order, needs_booster,
    student_name_snapshot, school_name_snapshot, school_address_snapshot,
    dismissal_time_snapshot, responsible_staff_id, responsible_staff_name_snapshot,
    created_by, updated_by
  )
  SELECT
    v_route.id, v_student.student_id, v_student.school_id, v_seat,
    (SELECT COALESCE(MAX(order_index), 0) + 1 FROM asp_route_stops WHERE route_id = v_route.id),
    -- Children from one school share a stop, unless they were given different ones.
    (SELECT MIN(stop_order) FROM asp_route_stops
      WHERE route_id = v_route.id AND school_id = v_student.school_id
      HAVING COUNT(DISTINCT COALESCE(stop_order, '')) = 1),
    v_student.needs_booster, v_student.student_name_snapshot, v_student.school_name_snapshot,
    school.address, COALESCE(v_student.dismissal_time, school.standard_dismissal_time),
    p_responsible_staff_id, (SELECT name FROM asp_staff WHERE id = p_responsible_staff_id),
    auth.uid(), auth.uid()
  FROM asp_schools school WHERE school.id = v_student.school_id
  RETURNING * INTO v_stop;
  DELETE FROM asp_plan_changes
  WHERE plan_id = v_route.plan_id AND kind = 'unseated' AND subject_id = p_student_id;

  PERFORM public.resequence_route_stops_internal(v_route.id);
  SELECT * INTO v_stop FROM asp_route_stops WHERE id = v_stop.id;
  PERFORM public.write_rpc_audit('route_stop', v_stop.id, 'create',
    jsonb_build_object('route_id', p_route_id, 'student_id', p_student_id, 'seat_number', v_seat));
  RETURN v_stop;
END;
$$;

-- Seats as many of a school's children as there are free seats. Returns how many.
CREATE OR REPLACE FUNCTION public.assign_route_school_group(p_route_id uuid, p_school_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_route asp_routes%ROWTYPE;
  v_student_id uuid;
  v_count integer := 0;
BEGIN
  v_route := public.asp_edit_trip(p_route_id);
  IF public.asp_free_seat(p_route_id) IS NULL THEN
    RAISE EXCEPTION 'No free seats on this trip';
  END IF;
  FOR v_student_id IN
    SELECT plan_student.student_id
    FROM asp_route_plan_students plan_student
    WHERE plan_student.plan_id = v_route.plan_id
      AND plan_student.school_id = p_school_id
      AND plan_student.attendance_status IN ('P', 'E', 'ED')
      AND NOT EXISTS (
        SELECT 1 FROM asp_route_stops stop JOIN asp_routes route ON route.id = stop.route_id
        WHERE route.plan_id = v_route.plan_id AND stop.student_id = plan_student.student_id
      )
    ORDER BY plan_student.student_name_snapshot
  LOOP
    EXIT WHEN public.asp_free_seat(p_route_id) IS NULL;
    PERFORM public.assign_route_student(p_route_id, v_student_id, NULL);
    v_count := v_count + 1;
  END LOOP;
  IF v_count = 0 THEN RAISE EXCEPTION 'School has no unassigned routable students'; END IF;
  RETURN v_count;
END;
$$;

-- Children who do not fit the new vehicle go back to the list to seat, and are named as a change.
CREATE OR REPLACE FUNCTION public.set_route_vehicle(p_route_id uuid, p_vehicle_id uuid)
RETURNS asp_routes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_route asp_routes%ROWTYPE;
  v_vehicle asp_vehicles%ROWTYPE;
  v_stop record;
  v_seat integer;
BEGIN
  v_route := public.asp_edit_trip(p_route_id);
  IF p_vehicle_id IS NOT NULL THEN
    SELECT * INTO v_vehicle FROM asp_vehicles WHERE id = p_vehicle_id AND is_active;
    IF NOT FOUND THEN RAISE EXCEPTION 'Vehicle must be active'; END IF;
  END IF;

  UPDATE asp_routes SET vehicle_id = p_vehicle_id, vehicle_name_snapshot = v_vehicle.name,
    plate_number_snapshot = v_vehicle.license_plate, updated_by = auth.uid()
  WHERE id = p_route_id RETURNING * INTO v_route;
  -- Staff the previous version of the app set for this vehicle and day fill a blank trip.
  UPDATE asp_routes route SET
    driver_staff_id = COALESCE(route.driver_staff_id, (SELECT staff_id FROM asp_staff_assignments
      WHERE date = route.date AND vehicle_id = route.vehicle_id AND role = 'driver')),
    helper_staff_id = COALESCE(route.helper_staff_id, (SELECT staff_id FROM asp_staff_assignments
      WHERE date = route.date AND vehicle_id = route.vehicle_id AND role = 'helper'))
  WHERE route.id = p_route_id RETURNING * INTO v_route;
  UPDATE asp_routes route SET
    driver_name_snapshot = COALESCE(route.driver_name_snapshot,
      (SELECT name FROM asp_staff WHERE id = route.driver_staff_id)),
    helper_name_snapshot = COALESCE(route.helper_name_snapshot,
      (SELECT name FROM asp_staff WHERE id = route.helper_staff_id))
  WHERE route.id = p_route_id RETURNING * INTO v_route;

  FOR v_stop IN
    SELECT * FROM asp_route_stops
    WHERE route_id = p_route_id AND seat_number > COALESCE(v_vehicle.kids_seats, 0)
    ORDER BY seat_number
  LOOP
    v_seat := public.asp_free_seat(p_route_id);
    IF v_seat IS NOT NULL THEN
      UPDATE asp_route_stops SET seat_number = v_seat, updated_by = auth.uid() WHERE id = v_stop.id;
      CONTINUE;
    END IF;
    DELETE FROM asp_route_stops WHERE id = v_stop.id;
    INSERT INTO asp_plan_changes(plan_id, kind, subject_id, subject_name, detail)
    VALUES (v_route.plan_id, 'unseated', v_stop.student_id, v_stop.student_name_snapshot,
      'No seat after the vehicle changed')
    ON CONFLICT (plan_id, kind, subject_id) DO UPDATE SET detail = EXCLUDED.detail;
    PERFORM public.write_rpc_audit('route_stop', v_stop.id, 'delete',
      jsonb_build_object('route_id', p_route_id, 'student_id', v_stop.student_id,
        'vehicle_id', p_vehicle_id));
  END LOOP;

  PERFORM public.resequence_route_stops_internal(p_route_id);
  PERFORM public.write_rpc_audit('route', p_route_id, 'update',
    jsonb_build_object('vehicle_id', p_vehicle_id));
  RETURN v_route;
END;
$$;

-- As on the sheet, whoever is responsible for seat 1 drives, and the next responsible person in
-- seat order after the driver who is not the driver helps, unless someone was chosen for either.
CREATE FUNCTION public.asp_prefill_driver(p_route_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE asp_routes route SET driver_staff_id = stop.responsible_staff_id,
    driver_name_snapshot = stop.responsible_staff_name_snapshot
  FROM asp_route_stops stop
  WHERE route.id = p_route_id AND route.driver_staff_id IS NULL
    AND stop.route_id = route.id AND stop.seat_number = 1
    AND public.asp_staff_works(stop.responsible_staff_id, route.date);

  UPDATE asp_routes route SET helper_staff_id = next.responsible_staff_id,
    helper_name_snapshot = next.responsible_staff_name_snapshot
  FROM (
    SELECT stop.responsible_staff_id, stop.responsible_staff_name_snapshot
    FROM asp_route_stops stop JOIN asp_routes trip ON trip.id = stop.route_id
    WHERE stop.route_id = p_route_id AND stop.responsible_staff_id IS NOT NULL
      AND stop.responsible_staff_id IS DISTINCT FROM trip.driver_staff_id
      AND public.asp_staff_works(stop.responsible_staff_id, trip.date)
    -- Seats after the driver's first one come first, then those before it.
    ORDER BY stop.seat_number <= COALESCE((SELECT MIN(seat_number) FROM asp_route_stops
        WHERE route_id = p_route_id AND responsible_staff_id = trip.driver_staff_id), 0),
      stop.seat_number
    LIMIT 1
  ) next
  WHERE route.id = p_route_id AND route.helper_staff_id IS NULL;
$$;
REVOKE ALL ON FUNCTION public.asp_prefill_driver(uuid) FROM PUBLIC, anon, authenticated;

-- Types a stop order, then arranges the seats by it: numbers, then words, then blank.
CREATE FUNCTION public.asp_set_stop_order(p_stop_id uuid, p_order text, p_whole_school boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stop asp_route_stops%ROWTYPE;
BEGIN
  SELECT * INTO v_stop FROM asp_route_stops WHERE id = p_stop_id;
  PERFORM public.asp_edit_trip(v_stop.route_id);
  UPDATE asp_route_stops SET stop_order = NULLIF(trim(p_order), ''), updated_by = auth.uid()
  WHERE route_id = v_stop.route_id
    AND (id = p_stop_id OR (p_whole_school AND school_id = v_stop.school_id));
  -- Children at the same stop keep the order they sit in.
  UPDATE asp_route_stops SET order_index = seat_number WHERE route_id = v_stop.route_id;
  PERFORM public.resequence_route_stops_internal(v_stop.route_id);
  UPDATE asp_route_stops SET seat_number = seat_number + 1000 WHERE route_id = v_stop.route_id;
  UPDATE asp_route_stops SET seat_number = order_index WHERE route_id = v_stop.route_id;
  PERFORM public.asp_prefill_driver(v_stop.route_id);
  PERFORM public.write_rpc_audit('route_stop', p_stop_id, 'update',
    jsonb_build_object('stop_order', p_order, 'whole_school', p_whole_school));
END;
$$;

CREATE FUNCTION public.asp_set_responsible(p_stop_id uuid, p_staff_id uuid, p_whole_school boolean)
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
    AND (id = p_stop_id OR (p_whole_school AND school_id = v_stop.school_id));
  PERFORM public.asp_prefill_driver(v_stop.route_id);
  PERFORM public.write_rpc_audit('route_stop', p_stop_id, 'update',
    jsonb_build_object('responsible_staff_id', p_staff_id, 'whole_school', p_whole_school));
END;
$$;

REVOKE ALL ON FUNCTION public.asp_set_stop_order(uuid, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.asp_set_responsible(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.asp_set_stop_order(uuid, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.asp_set_responsible(uuid, uuid, boolean) TO authenticated;
