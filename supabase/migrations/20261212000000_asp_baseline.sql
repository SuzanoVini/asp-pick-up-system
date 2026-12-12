-- The pick-up (ASP) schema as one migration, made from the standalone app's live schema
-- after migrations 00001-00042 (scripts/make-asp-baseline.py). It runs on top of the gym's
-- schema: user_profiles, is_owner(), set_updated_at(), members and staff_members come from
-- there (supabase/migrations/20260101000000_host_gym_stub.sql stands in for them in this repo).
-- Every function is prefixed asp_; functions nothing called any more were left out:
-- none.

SET check_function_bodies = false;

-- The enrollment overlap rule (an EXCLUDE constraint on uuid) needs it.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE OR REPLACE FUNCTION "public"."asp_add_child"("p_student" "jsonb", "p_enrollment" "jsonb", "p_guardians" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_student_id uuid;
BEGIN
  PERFORM public.asp_require_rpc_role();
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

  PERFORM public.asp_write_rpc_audit('student', v_student_id, 'create',
    jsonb_build_object('student', p_student, 'enrollment', p_enrollment));
  RETURN v_student_id;
END;
$$;

ALTER FUNCTION "public"."asp_add_child"("p_student" "jsonb", "p_enrollment" "jsonb", "p_guardians" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_audit_setting"("p_key" "text", "p_action" "text", "p_changes" "jsonb") RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT public.asp_write_rpc_audit('setting', md5('asp_settings:' || p_key)::uuid, p_action,
    p_changes || jsonb_build_object('key', p_key));
$$;

ALTER FUNCTION "public"."asp_audit_setting"("p_key" "text", "p_action" "text", "p_changes" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_carry_over"("p_plan_id" "uuid", "p_date" "date") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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

  PERFORM public.asp_resequence_route_stops_internal(id), public.asp_prefill_driver(id)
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

ALTER FUNCTION "public"."asp_carry_over"("p_plan_id" "uuid", "p_date" "date") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_change_attendance"("p_student_id" "uuid", "p_date" "date", "p_status" "text", "p_dismissal_time" time without time zone, "p_rows" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM public.asp_require_rpc_role();
  PERFORM public.asp_lock_day(p_date);
  IF p_status IS NULL THEN
    UPDATE asp_daily_attendance SET
      is_manual_override = false, effective_dismissal_time = NULL, modified_by = 'system',
      updated_by = auth.uid()
    WHERE student_id = p_student_id AND date = p_date
    RETURNING id INTO v_id;
  ELSE
    IF p_status NOT IN ('P', 'A', 'N', 'E', 'ED', 'D') THEN
      RAISE EXCEPTION 'Invalid attendance status';
    END IF;
    INSERT INTO asp_daily_attendance(
      student_id, date, status, original_status, effective_dismissal_time, is_manual_override,
      applied_rule_ids, modified_by, resolved_status, created_by, updated_by
    ) VALUES (
      p_student_id, p_date, p_status, p_status, p_dismissal_time, true,
      ARRAY[]::uuid[], 'manual', p_status, auth.uid(), auth.uid()
    )
    ON CONFLICT (student_id, date) DO UPDATE SET
      status = EXCLUDED.status,
      effective_dismissal_time = EXCLUDED.effective_dismissal_time,
      is_manual_override = true,
      modified_by = 'manual',
      resolved_status = EXCLUDED.resolved_status,
      updated_by = auth.uid()
    RETURNING id INTO v_id;
  END IF;

  PERFORM public.asp_save_attendance(p_date, p_rows);
  IF v_id IS NOT NULL THEN
    PERFORM public.asp_write_rpc_audit('attendance', v_id, 'update',
      jsonb_build_object('student_id', p_student_id, 'date', p_date,
        'status', COALESCE(p_status, 'automatic'), 'dismissal_time', p_dismissal_time));
  END IF;
END;
$$;

ALTER FUNCTION "public"."asp_change_attendance"("p_student_id" "uuid", "p_date" "date", "p_status" "text", "p_dismissal_time" time without time zone, "p_rows" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_check_trip_fits"("p_route_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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

ALTER FUNCTION "public"."asp_check_trip_fits"("p_route_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_copy_vehicle_staff"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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

ALTER FUNCTION "public"."asp_copy_vehicle_staff"() OWNER TO "postgres";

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
  LEFT JOIN asp_staff helper
    ON helper.id = vehicle.default_helper_id AND public.asp_staff_works(helper.id, p_date)
  WHERE vehicle.is_active AND vehicle.is_automatic AND NOT EXISTS (
    SELECT 1 FROM asp_routes WHERE plan_id = v_plan_id AND vehicle_id = vehicle.id
  );
  PERFORM public.asp_write_rpc_audit('route_plan', v_plan_id, 'create',
    jsonb_build_object('date', p_date, 'copied_last_week', p_copy_last_week));
  RETURN v_plan_id;
END;
$$;

ALTER FUNCTION "public"."asp_create_plan"("p_date" "date", "p_rows" "jsonb", "p_copy_last_week" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_delete_student"("p_student_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_date date;
  v_route_id uuid;
  v_routes uuid[];
  v_plans uuid[];
BEGIN
  PERFORM public.asp_require_rpc_role(false);

  -- Every day the child appears on, locked in date order like any other change to a day. The days
  -- come first and the child after, the order attendance sync takes them in, so the two cannot
  -- wait on each other.
  FOR v_date IN
    SELECT DISTINCT day FROM (
      SELECT route.date AS day FROM asp_route_stops stop
      JOIN asp_routes route ON route.id = stop.route_id WHERE stop.student_id = p_student_id
      UNION
      SELECT plan.plan_date FROM asp_route_plan_students entry
      JOIN asp_route_plans plan ON plan.id = entry.plan_id WHERE entry.student_id = p_student_id
    ) days ORDER BY day
  LOOP
    PERFORM public.asp_lock_day(v_date);
  END LOOP;
  PERFORM 1 FROM asp_students WHERE id = p_student_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That child no longer exists';
  END IF;

  -- The log keeps only that a child was deleted, not who.
  PERFORM public.asp_write_rpc_audit('student', p_student_id, 'delete', '{}'::jsonb);

  v_routes := ARRAY(SELECT DISTINCT route_id FROM asp_route_stops WHERE student_id = p_student_id);
  v_plans := ARRAY(SELECT DISTINCT plan_id FROM asp_route_plan_students WHERE student_id = p_student_id);
  DELETE FROM asp_route_stops WHERE student_id = p_student_id;
  DELETE FROM asp_route_plan_students WHERE student_id = p_student_id;
  -- Notices about the child, which carry their name.
  DELETE FROM asp_plan_changes WHERE subject_id = p_student_id;
  DELETE FROM asp_calendar_rules WHERE target_student_id = p_student_id;
  UPDATE asp_sync_events SET student_id = NULL WHERE student_id = p_student_id;
  DELETE FROM asp_students WHERE id = p_student_id;

  -- Tidy each trip the way removing a child by hand does; the seat itself is left empty.
  FOREACH v_route_id IN ARRAY v_routes LOOP
    PERFORM public.asp_resequence_route_stops_internal(v_route_id);
  END LOOP;

  -- Each plan's totals, counted again without the child, as attendance sync counts them.
  UPDATE asp_route_plans plan SET
    present_count = counts.present_count,
    routable_count = counts.routable_count,
    drop_off_count = counts.drop_off_count,
    absent_count = counts.absent_count,
    school_count = counts.school_count,
    updated_by = auth.uid()
  FROM (
    SELECT plan_ids.id,
      COUNT(student.id) FILTER (WHERE student.is_present)::integer AS present_count,
      COUNT(student.id) FILTER (WHERE student.is_present AND student.school_id IS NOT NULL)::integer
        AS routable_count,
      COUNT(student.id) FILTER (WHERE student.attendance_status = 'D')::integer AS drop_off_count,
      COUNT(student.id) FILTER (WHERE student.attendance_status = 'A')::integer AS absent_count,
      COUNT(DISTINCT student.school_id) FILTER (WHERE student.is_present)::integer AS school_count
    FROM unnest(v_plans) AS plan_ids(id)
    LEFT JOIN (
      SELECT *, attendance_status IN ('P', 'E', 'ED') AS is_present FROM asp_route_plan_students
    ) student ON student.plan_id = plan_ids.id
    GROUP BY plan_ids.id
  ) counts
  WHERE plan.id = counts.id;
END;
$$;

ALTER FUNCTION "public"."asp_delete_student"("p_student_id" "uuid") OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_routes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "date" "date" NOT NULL,
    "vehicle_id" "uuid",
    "status" "text" DEFAULT 'draft'::"text" NOT NULL,
    "total_distance_km" numeric,
    "vehicle_name_snapshot" "text",
    "driver_name_snapshot" "text",
    "helper_name_snapshot" "text",
    "exported_at" timestamp with time zone,
    "exported_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "plan_id" "uuid",
    "run_number" integer DEFAULT 1 NOT NULL,
    "plate_number_snapshot" "text",
    "driver_staff_id" "uuid",
    "helper_staff_id" "uuid",
    "trip_label" "text",
    "trip_notes" "text",
    "driver_is_manual" boolean DEFAULT false NOT NULL,
    "helper_is_manual" boolean DEFAULT false NOT NULL,
    CONSTRAINT "asp_routes_run_number_check" CHECK (("run_number" > 0)),
    CONSTRAINT "asp_routes_status_check" CHECK (("status" = ANY (ARRAY['draft'::"text", 'active'::"text", 'completed'::"text", 'stale'::"text"])))
);

ALTER TABLE "public"."asp_routes" OWNER TO "postgres";

COMMENT ON COLUMN "public"."asp_routes"."driver_is_manual" IS 'Chosen by hand, so seat changes leave it alone.';

COMMENT ON COLUMN "public"."asp_routes"."helper_is_manual" IS 'Chosen by hand, so seat changes leave it alone.';

CREATE OR REPLACE FUNCTION "public"."asp_edit_trip"("p_route_id" "uuid") RETURNS "public"."asp_routes"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_route asp_routes%ROWTYPE;
BEGIN
  PERFORM public.asp_require_rpc_role();
  PERFORM public.asp_lock_day(date) FROM asp_routes WHERE id = p_route_id;
  SELECT route.* INTO v_route
  FROM asp_routes route JOIN asp_route_plans plan ON plan.id = route.plan_id
  WHERE route.id = p_route_id AND plan.status = 'draft' AND route.status <> 'completed'
  FOR UPDATE OF route;
  IF NOT FOUND THEN RAISE EXCEPTION 'Route is not editable'; END IF;
  RETURN v_route;
END;
$$;

ALTER FUNCTION "public"."asp_edit_trip"("p_route_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_free_seat"("p_route_id" "uuid") RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT MIN(seat)
  FROM asp_routes route
  JOIN asp_vehicles vehicle ON vehicle.id = route.vehicle_id,
  generate_series(1, vehicle.kids_seats) seat
  WHERE route.id = p_route_id AND NOT EXISTS (
    SELECT 1 FROM asp_route_stops stop WHERE stop.route_id = route.id AND stop.seat_number = seat
  );
$$;

ALTER FUNCTION "public"."asp_free_seat"("p_route_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_lock_day"("p_date" "date") RETURNS "void"
    LANGUAGE "sql"
    AS $$
  SELECT pg_advisory_xact_lock(hashtext('asp_day'), p_date - '2000-01-01'::date);
$$;

ALTER FUNCTION "public"."asp_lock_day"("p_date" "date") OWNER TO "postgres";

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

ALTER FUNCTION "public"."asp_prefill_driver"("p_route_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_reset_setting"("p_key" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_old jsonb;
BEGIN
  PERFORM public.asp_require_rpc_role();
  DELETE FROM asp_settings WHERE key = p_key RETURNING value INTO v_old;
  IF FOUND THEN
    PERFORM public.asp_audit_setting(p_key, 'delete', jsonb_build_object('from', v_old));
  END IF;
END;
$$;

ALTER FUNCTION "public"."asp_reset_setting"("p_key" "text") OWNER TO "postgres";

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
    is_manual boolean, manual_time time, is_outside_program boolean
  )
  LEFT JOIN asp_daily_attendance current
    ON current.student_id = row.student_id AND current.date = p_date
  -- Skip a row calculated before someone set or cleared this child's status by hand.
  WHERE current.id IS NULL OR row.is_outside_program OR (
    row.is_manual = current.is_manual_override
    AND (NOT row.is_manual OR (row.status = current.status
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

ALTER FUNCTION "public"."asp_save_attendance"("p_date" "date", "p_rows" "jsonb") OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_route_exports" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "route_id" "uuid" NOT NULL,
    "version" integer NOT NULL,
    "fingerprint" "text" NOT NULL,
    "filename" "text" NOT NULL,
    "document" "jsonb" NOT NULL,
    "override_reason" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    CONSTRAINT "asp_route_exports_version_check" CHECK (("version" > 0))
);

ALTER TABLE "public"."asp_route_exports" OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_save_export"("p_route_id" "uuid", "p_fingerprint" "text", "p_filename" "text", "p_document" "jsonb", "p_override_reason" "text", "p_checked" "jsonb") RETURNS "public"."asp_route_exports"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_export asp_route_exports%ROWTYPE;
BEGIN
  PERFORM public.asp_require_rpc_role();
  PERFORM public.asp_lock_day(date) FROM asp_routes WHERE id = p_route_id;
  PERFORM 1 FROM asp_routes WHERE id = p_route_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Route not found'; END IF;
  IF p_checked IS DISTINCT FROM (
    SELECT jsonb_build_object('driver', route.driver_staff_id, 'helper', route.helper_staff_id,
      'vehicle', route.vehicle_id, 'label', route.trip_label, 'notes', route.trip_notes,
      'seats', COALESCE((SELECT jsonb_agg(concat_ws(':', stop.student_id, stop.seat_number,
          COALESCE(stop.stop_order, ''), COALESCE(stop.responsible_staff_id::text, ''),
          COALESCE(stop.dismissal_time_snapshot::text, ''), stop.needs_booster::text,
          stop.student_name_snapshot, stop.school_name_snapshot,
          COALESCE(stop.school_address_snapshot, ''), COALESCE(stop.responsible_staff_name_snapshot, ''))
        ORDER BY stop.seat_number) FROM asp_route_stops stop WHERE stop.route_id = route.id), '[]'))
    FROM asp_routes route WHERE route.id = p_route_id
  ) THEN
    RAISE EXCEPTION 'The route changed while it was being exported. Please export again.';
  END IF;
  SELECT * INTO v_export FROM asp_route_exports
  WHERE route_id = p_route_id ORDER BY version DESC LIMIT 1;
  IF FOUND AND v_export.fingerprint = p_fingerprint THEN
    -- The same PDF again, but an override still needs its reason on record.
    IF NULLIF(trim(p_override_reason), '') IS NOT NULL THEN
      PERFORM public.asp_write_rpc_audit('route', p_route_id, 'update', jsonb_build_object(
        'exported_version', v_export.version, 'override_reason', trim(p_override_reason)));
    END IF;
    RETURN v_export;
  END IF;

  INSERT INTO asp_route_exports(route_id, version, fingerprint, filename, document,
    override_reason, created_by)
  VALUES (p_route_id, COALESCE(v_export.version, 0) + 1, p_fingerprint, p_filename,
    jsonb_set(p_document, '{version}', to_jsonb(COALESCE(v_export.version, 0) + 1)),
    NULLIF(trim(p_override_reason), ''), auth.uid())
  RETURNING * INTO v_export;
  UPDATE asp_routes SET exported_at = now(), exported_by = auth.uid() WHERE id = p_route_id;
  PERFORM public.asp_write_rpc_audit('route', p_route_id, 'update', jsonb_build_object(
    'exported_version', v_export.version, 'override_reason', v_export.override_reason));
  RETURN v_export;
END;
$$;

ALTER FUNCTION "public"."asp_save_export"("p_route_id" "uuid", "p_fingerprint" "text", "p_filename" "text", "p_document" "jsonb", "p_override_reason" "text", "p_checked" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_save_settings"("p_values" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_key text;
  v_value jsonb;
  v_old jsonb;
BEGIN
  PERFORM public.asp_require_rpc_role();
  FOR v_key, v_value IN SELECT key, value FROM jsonb_each(p_values) LOOP
    SELECT value INTO v_old FROM asp_settings WHERE key = v_key FOR UPDATE;
    IF v_old IS DISTINCT FROM v_value THEN
      INSERT INTO asp_settings(key, value, updated_by) VALUES (v_key, v_value, auth.uid())
      ON CONFLICT (key) DO UPDATE
        SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by;
      PERFORM public.asp_audit_setting(v_key, 'update', jsonb_build_object('from', v_old, 'to', v_value));
    END IF;
  END LOOP;
END;
$$;

ALTER FUNCTION "public"."asp_save_settings"("p_values" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_set_responsible"("p_stop_id" "uuid", "p_staff_id" "uuid", "p_whole_school" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
  PERFORM public.asp_write_rpc_audit('route_stop', p_stop_id, 'update',
    jsonb_build_object('responsible_staff_id', p_staff_id, 'whole_school', p_whole_school));
END;
$$;

ALTER FUNCTION "public"."asp_set_responsible"("p_stop_id" "uuid", "p_staff_id" "uuid", "p_whole_school" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_set_stop_order"("p_stop_id" "uuid", "p_order" "text", "p_whole_school" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
  PERFORM public.asp_resequence_route_stops_internal(v_stop.route_id);
  UPDATE asp_route_stops SET seat_number = seat_number + 1000 WHERE route_id = v_stop.route_id;
  UPDATE asp_route_stops SET seat_number = order_index WHERE route_id = v_stop.route_id;
  PERFORM public.asp_prefill_driver(v_stop.route_id);
  PERFORM public.asp_write_rpc_audit('route_stop', p_stop_id, 'update',
    jsonb_build_object('stop_order', p_order, 'whole_school', p_whole_school));
END;
$$;

ALTER FUNCTION "public"."asp_set_stop_order"("p_stop_id" "uuid", "p_order" "text", "p_whole_school" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_set_trip_label"("p_route_id" "uuid", "p_label" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  PERFORM public.asp_edit_trip(p_route_id);
  UPDATE asp_routes SET trip_label = NULLIF(trim(p_label), ''), updated_by = auth.uid()
  WHERE id = p_route_id;
  PERFORM public.asp_write_rpc_audit('route', p_route_id, 'update',
    jsonb_build_object('trip_label', p_label));
END;
$$;

ALTER FUNCTION "public"."asp_set_trip_label"("p_route_id" "uuid", "p_label" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_set_trip_notes"("p_route_id" "uuid", "p_notes" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  PERFORM public.asp_edit_trip(p_route_id);
  -- One paragraph of at most 300 characters, so the notes always fit on the page.
  UPDATE asp_routes
  SET trip_notes = NULLIF(left(trim(regexp_replace(p_notes, '\s+', ' ', 'g')), 300), ''),
    updated_by = auth.uid()
  WHERE id = p_route_id;
  PERFORM public.asp_write_rpc_audit('route', p_route_id, 'update',
    jsonb_build_object('trip_notes', p_notes));
END;
$$;

ALTER FUNCTION "public"."asp_set_trip_notes"("p_route_id" "uuid", "p_notes" "text") OWNER TO "postgres";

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

ALTER FUNCTION "public"."asp_set_trip_staff"("p_route_id" "uuid", "p_role" "text", "p_staff_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_staff_works"("p_staff_id" "uuid", "p_date" "date") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE((
    SELECT COALESCE(exception.is_available,
      trim(to_char(p_date, 'Dy')) = ANY (staff.standing_days))
    FROM asp_staff staff
    LEFT JOIN asp_staff_availability exception
      ON exception.staff_id = staff.id AND exception.date = p_date
    WHERE staff.id = p_staff_id AND staff.is_active
  ), false);
$$;

ALTER FUNCTION "public"."asp_staff_works"("p_staff_id" "uuid", "p_date" "date") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_status_name"("p_status" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  SELECT CASE p_status
    WHEN 'A' THEN 'Absent'
    WHEN 'N' THEN 'Not scheduled'
    WHEN 'D' THEN 'Drop-off only'
    WHEN 'P' THEN 'No school on record'
    WHEN 'E' THEN 'No school on record'
    WHEN 'ED' THEN 'No school on record'
    ELSE 'No longer in the program'
  END;
$$;

ALTER FUNCTION "public"."asp_status_name"("p_status" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_stop_fits"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  PERFORM public.asp_check_trip_fits(NEW.route_id);
  RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."asp_stop_fits"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_today"() RETURNS "date"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  -- An unknown time zone falls back, as it does in the app, rather than stopping every save.
  SELECT (now() AT TIME ZONE COALESCE((
    SELECT zone.name FROM asp_settings setting
    JOIN pg_timezone_names zone ON zone.name = setting.value #>> '{}'
    WHERE setting.key = 'timezone'
  ), 'America/Vancouver'))::date;
$$;

ALTER FUNCTION "public"."asp_today"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_trim_drop_off_days"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.drop_off_days := ARRAY(
    SELECT day FROM unnest(NEW.contract_days) AS day WHERE day = ANY (NEW.drop_off_days)
  );
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."asp_trim_drop_off_days"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_trip_fits"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  PERFORM public.asp_check_trip_fits(NEW.id);
  RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."asp_trip_fits"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_trip_staff_follow_seats"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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

ALTER FUNCTION "public"."asp_trip_staff_follow_seats"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_trip_staff_follow_vehicle"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  PERFORM public.asp_prefill_driver(NEW.id);
  RETURN NULL;
END;
$$;

ALTER FUNCTION "public"."asp_trip_staff_follow_vehicle"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_vehicle_fits"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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

ALTER FUNCTION "public"."asp_vehicle_fits"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_assign_route_school_group"("p_route_id" "uuid", "p_school_id" "uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
    PERFORM public.asp_assign_route_student(p_route_id, v_student_id, NULL);
    v_count := v_count + 1;
  END LOOP;
  IF v_count = 0 THEN RAISE EXCEPTION 'School has no unassigned routable students'; END IF;
  RETURN v_count;
END;
$$;

ALTER FUNCTION "public"."asp_assign_route_school_group"("p_route_id" "uuid", "p_school_id" "uuid") OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_route_stops" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "route_id" "uuid" NOT NULL,
    "student_id" "uuid" NOT NULL,
    "school_id" "uuid" NOT NULL,
    "seat_number" integer NOT NULL,
    "order_index" integer NOT NULL,
    "distance_from_prev_km" numeric,
    "duration_from_prev_min" numeric,
    "needs_booster" boolean DEFAULT false NOT NULL,
    "student_name_snapshot" "text" NOT NULL,
    "school_name_snapshot" "text" NOT NULL,
    "school_address_snapshot" "text",
    "dismissal_time_snapshot" time without time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "responsible_staff_id" "uuid",
    "responsible_staff_name_snapshot" "text",
    "stop_order" "text",
    CONSTRAINT "asp_route_stops_order_index_nonnegative" CHECK (("order_index" >= 0)),
    CONSTRAINT "asp_route_stops_seat_number_positive" CHECK (("seat_number" > 0))
);

ALTER TABLE "public"."asp_route_stops" OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_assign_route_student"("p_route_id" "uuid", "p_student_id" "uuid", "p_responsible_staff_id" "uuid", "p_seat_number" integer DEFAULT NULL::integer) RETURNS "public"."asp_route_stops"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
    PERFORM public.asp_write_rpc_audit('route_stop', v_bumped_stop_id, 'delete',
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

  PERFORM public.asp_resequence_route_stops_internal(v_route.id);
  SELECT * INTO v_stop FROM asp_route_stops WHERE id = v_stop.id;
  PERFORM public.asp_write_rpc_audit('route_stop', v_stop.id, 'create',
    jsonb_build_object('route_id', p_route_id, 'student_id', p_student_id, 'seat_number', v_seat));
  RETURN v_stop;
END;
$$;

ALTER FUNCTION "public"."asp_assign_route_student"("p_route_id" "uuid", "p_student_id" "uuid", "p_responsible_staff_id" "uuid", "p_seat_number" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_create_route_lane"("p_plan_id" "uuid") RETURNS "public"."asp_routes"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_plan asp_route_plans%ROWTYPE;
  v_route asp_routes%ROWTYPE;
BEGIN
  PERFORM public.asp_require_rpc_role(false);
  SELECT * INTO v_plan FROM asp_route_plans WHERE id = p_plan_id FOR UPDATE;
  IF NOT FOUND OR v_plan.status <> 'draft' THEN RAISE EXCEPTION 'Route plan is not editable'; END IF;
  INSERT INTO asp_routes(date, plan_id, run_number, vehicle_id, vehicle_name_snapshot, status, created_by, updated_by)
  SELECT v_plan.plan_date, v_plan.id, COALESCE(MAX(run_number), 0) + 1, NULL, NULL, 'draft', auth.uid(), auth.uid()
  FROM asp_routes WHERE plan_id = v_plan.id
  RETURNING * INTO v_route;
  PERFORM public.asp_write_rpc_audit('route', v_route.id, 'create', jsonb_build_object('plan_id', p_plan_id, 'run_number', v_route.run_number));
  RETURN v_route;
END;
$$;

ALTER FUNCTION "public"."asp_create_route_lane"("p_plan_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_delete_route_lane"("p_route_id" "uuid", "p_confirm_nonempty" boolean) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_plan_status text;
  v_route_status text;
BEGIN
  PERFORM public.asp_require_rpc_role(false);
  SELECT plan.status, route.status INTO v_plan_status, v_route_status
  FROM asp_routes route JOIN asp_route_plans plan ON plan.id = route.plan_id
  WHERE route.id = p_route_id FOR UPDATE OF route;
  IF NOT FOUND OR v_plan_status <> 'draft' OR v_route_status = 'completed' THEN RAISE EXCEPTION 'Route is not editable'; END IF;
  IF EXISTS (SELECT 1 FROM asp_route_stops WHERE route_id = p_route_id) AND NOT COALESCE(p_confirm_nonempty, false) THEN
    RAISE EXCEPTION 'Route deletion requires confirmation';
  END IF;
  PERFORM public.asp_write_rpc_audit('route', p_route_id, 'delete', jsonb_build_object('confirmed_nonempty', p_confirm_nonempty));
  DELETE FROM asp_routes WHERE id = p_route_id;
  RETURN p_route_id;
END;
$$;

ALTER FUNCTION "public"."asp_delete_route_lane"("p_route_id" "uuid", "p_confirm_nonempty" boolean) OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_route_plans" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "plan_date" "date" NOT NULL,
    "status" "text" DEFAULT 'draft'::"text" NOT NULL,
    "present_count" integer DEFAULT 0 NOT NULL,
    "routable_count" integer DEFAULT 0 NOT NULL,
    "drop_off_count" integer DEFAULT 0 NOT NULL,
    "absent_count" integer DEFAULT 0 NOT NULL,
    "school_count" integer DEFAULT 0 NOT NULL,
    "generated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "generated_by" "uuid",
    "finalized_at" timestamp with time zone,
    "finalized_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    CONSTRAINT "asp_route_plans_absent_count_check" CHECK (("absent_count" >= 0)),
    CONSTRAINT "asp_route_plans_drop_off_count_check" CHECK (("drop_off_count" >= 0)),
    CONSTRAINT "asp_route_plans_present_count_check" CHECK (("present_count" >= 0)),
    CONSTRAINT "asp_route_plans_routable_count_check" CHECK (("routable_count" >= 0)),
    CONSTRAINT "asp_route_plans_school_count_check" CHECK (("school_count" >= 0)),
    CONSTRAINT "asp_route_plans_status_check" CHECK (("status" = ANY (ARRAY['draft'::"text", 'finalized'::"text"])))
);

ALTER TABLE "public"."asp_route_plans" OWNER TO "postgres";

COMMENT ON COLUMN "public"."asp_route_plans"."present_count" IS 'All students with attendance status P, E, or ED, including drop-off-only and missing-school students.';

COMMENT ON COLUMN "public"."asp_route_plans"."routable_count" IS 'Students with attendance status P, E, or ED, excluding drop-off-only and missing-school students.';

COMMENT ON COLUMN "public"."asp_route_plans"."drop_off_count" IS 'Students with a routable attendance status who are marked drop-off-only.';

COMMENT ON COLUMN "public"."asp_route_plans"."school_count" IS 'Distinct schools represented by routable students.';

CREATE OR REPLACE FUNCTION "public"."asp_finalize_route_plan"("p_plan_id" "uuid", "p_acknowledged_warnings" "text"[], "p_overridden_blockers" "text"[], "p_override_reason" "text") RETURNS "public"."asp_route_plans"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_plan asp_route_plans%ROWTYPE;
BEGIN
  PERFORM public.asp_require_rpc_role(false);
  SELECT * INTO v_plan FROM asp_route_plans WHERE id = p_plan_id FOR UPDATE;
  IF NOT FOUND OR v_plan.status <> 'draft' THEN
    RAISE EXCEPTION 'Route plan is not editable';
  END IF;
  IF cardinality(COALESCE(p_overridden_blockers, ARRAY[]::text[])) > 0
     AND NULLIF(trim(p_override_reason), '') IS NULL THEN
    RAISE EXCEPTION 'Override reason is required';
  END IF;

  UPDATE asp_routes route SET
    vehicle_name_snapshot = vehicle.name,
    plate_number_snapshot = vehicle.license_plate,
    driver_name_snapshot = driver.name,
    helper_name_snapshot = helper.name,
    status = CASE WHEN route.status = 'completed' THEN route.status ELSE 'active' END,
    updated_by = auth.uid()
  FROM asp_vehicles vehicle
  LEFT JOIN asp_staff_assignments driver_assignment
    ON driver_assignment.date = v_plan.plan_date
   AND driver_assignment.vehicle_id = vehicle.id
   AND driver_assignment.role = 'driver'
  LEFT JOIN asp_staff driver ON driver.id = driver_assignment.staff_id
  LEFT JOIN asp_staff_assignments helper_assignment
    ON helper_assignment.date = v_plan.plan_date
   AND helper_assignment.vehicle_id = vehicle.id
   AND helper_assignment.role = 'helper'
  LEFT JOIN asp_staff helper ON helper.id = helper_assignment.staff_id
  WHERE route.plan_id = v_plan.id AND route.vehicle_id = vehicle.id;

  UPDATE asp_routes
  SET status = 'active', updated_by = auth.uid()
  WHERE plan_id = v_plan.id AND status <> 'completed';

  UPDATE asp_route_stops stop
  SET responsible_staff_name_snapshot = staff.name,
      updated_by = auth.uid()
  FROM asp_staff staff, asp_routes route
  WHERE stop.route_id = route.id
    AND route.plan_id = v_plan.id
    AND stop.responsible_staff_id = staff.id;

  UPDATE asp_route_plans SET
    status = 'finalized', finalized_at = now(), finalized_by = auth.uid(), updated_by = auth.uid()
  WHERE id = v_plan.id
  RETURNING * INTO v_plan;

  PERFORM public.asp_write_rpc_audit(
    'route_plan', v_plan.id, 'update',
    jsonb_build_object(
      'finalized', true,
      'acknowledged_warnings', COALESCE(p_acknowledged_warnings, ARRAY[]::text[]),
      'overridden_blockers', COALESCE(p_overridden_blockers, ARRAY[]::text[]),
      'override_reason', p_override_reason
    )
  );
  RETURN v_plan;
END;
$$;

ALTER FUNCTION "public"."asp_finalize_route_plan"("p_plan_id" "uuid", "p_acknowledged_warnings" "text"[], "p_overridden_blockers" "text"[], "p_override_reason" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_move_route_stop"("p_stop_id" "uuid", "p_target_route_id" "uuid", "p_seat_number" integer DEFAULT NULL::integer) RETURNS "public"."asp_route_stops"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_stop asp_route_stops%ROWTYPE;
  v_source asp_routes%ROWTYPE;
  v_target asp_routes%ROWTYPE;
  v_source_plan_status text;
  v_target_plan_status text;
  v_source_seat integer;
  v_occupant_id uuid;
  v_parking_seat integer;
BEGIN
  PERFORM public.asp_require_rpc_role(false);
  IF p_seat_number IS NOT NULL AND p_seat_number < 1 THEN
    RAISE EXCEPTION 'Seat number must be a positive integer';
  END IF;
  SELECT * INTO v_stop FROM asp_route_stops WHERE id = p_stop_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Route stop not found'; END IF;
  SELECT * INTO v_source FROM asp_routes WHERE id = v_stop.route_id FOR UPDATE;
  SELECT status INTO v_source_plan_status FROM asp_route_plans WHERE id = v_source.plan_id;
  SELECT * INTO v_target FROM asp_routes WHERE id = p_target_route_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Target route not found'; END IF;
  SELECT status INTO v_target_plan_status FROM asp_route_plans WHERE id = v_target.plan_id;
  IF v_source.plan_id IS DISTINCT FROM v_target.plan_id OR v_source_plan_status <> 'draft' OR v_target_plan_status <> 'draft'
     OR v_source.status = 'completed' OR v_target.status = 'completed' THEN
    RAISE EXCEPTION 'Routes must be editable and belong to the same plan';
  END IF;

  v_source_seat := v_stop.seat_number;

  IF p_seat_number IS NOT NULL THEN
    SELECT id INTO v_occupant_id FROM asp_route_stops
    WHERE route_id = v_target.id AND seat_number = p_seat_number AND id <> p_stop_id;

    -- Phase 1: park the moving stop on a temporary seat well above any real
    -- one, so its old (route_id, seat_number) is free for the swap partner to
    -- claim. Same positive temp-offset idiom asp_resequence_route_stops_internal
    -- and asp_reorder_route_stops already use, so the seat_number > 0 CHECK from
    -- 00022 keeps holding throughout the swap.
    SELECT COALESCE(MAX(seat_number), 0) + 100 INTO v_parking_seat
    FROM asp_route_stops WHERE route_id = v_target.id;

    UPDATE asp_route_stops SET route_id = v_target.id, seat_number = v_parking_seat, updated_by = auth.uid()
    WHERE id = p_stop_id;

    IF v_occupant_id IS NOT NULL THEN
      -- Phase 2: the prior occupant of the target seat takes the moving
      -- stop's vacated source seat.
      UPDATE asp_route_stops SET route_id = v_source.id, seat_number = v_source_seat, updated_by = auth.uid()
      WHERE id = v_occupant_id;
    END IF;

    -- Phase 3: the moving stop lands on its requested target seat.
    UPDATE asp_route_stops SET seat_number = p_seat_number, updated_by = auth.uid()
    WHERE id = p_stop_id;
  ELSE
    UPDATE asp_route_stops SET
      route_id = v_target.id,
      seat_number = (SELECT COALESCE(MAX(seat_number), 0) + 1 FROM asp_route_stops WHERE route_id = v_target.id),
      order_index = (SELECT COALESCE(MAX(order_index), 0) + 1 FROM asp_route_stops WHERE route_id = v_target.id),
      updated_by = auth.uid()
    WHERE id = p_stop_id;
  END IF;

  PERFORM public.asp_resequence_route_stops_internal(v_source.id);
  -- Always compact the target route too: a seat-targeted move carries the
  -- stop's old order_index into the target lane, which can duplicate an
  -- existing order value there (order_index has no unique constraint, but
  -- duplicates make pickup order ambiguous). Compacting is a no-op when the
  -- target's order values are already dense.
  PERFORM public.asp_resequence_route_stops_internal(v_target.id);
  -- Re-read AFTER compaction so the returned row's order_index is current.
  SELECT * INTO v_stop FROM asp_route_stops WHERE id = p_stop_id;
  PERFORM public.asp_write_rpc_audit('route_stop', p_stop_id, 'update', jsonb_build_object('from_route_id', v_source.id, 'to_route_id', v_target.id, 'seat_number', p_seat_number));
  RETURN v_stop;
END;
$$;

ALTER FUNCTION "public"."asp_move_route_stop"("p_stop_id" "uuid", "p_target_route_id" "uuid", "p_seat_number" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_persist_materialized_attendance_and_sync_plan"("p_date" "date", "p_rows" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  PERFORM public.asp_require_rpc_role(true);

  INSERT INTO asp_daily_attendance(
    student_id, date, status, original_status, effective_dismissal_time,
    is_manual_override, applied_rule_ids, modified_by, materialized_at,
    created_by, updated_by
  )
  SELECT
    row.student_id, p_date, row.status, row.original_status,
    row.effective_dismissal_time, COALESCE(row.is_manual_override, false),
    row.applied_rule_ids, COALESCE(row.modified_by, 'system'),
    COALESCE(row.materialized_at, now()), auth.uid(), auth.uid()
  FROM jsonb_to_recordset(COALESCE(p_rows, '[]'::jsonb)) AS row(
    student_id uuid,
    date date,
    status text,
    original_status text,
    effective_dismissal_time time,
    is_manual_override boolean,
    applied_rule_ids uuid[],
    modified_by text,
    materialized_at timestamptz
  )
  ON CONFLICT (student_id, date) DO UPDATE SET
    status = CASE WHEN asp_daily_attendance.is_manual_override
      THEN asp_daily_attendance.status ELSE EXCLUDED.status END,
    original_status = CASE WHEN asp_daily_attendance.is_manual_override
      THEN asp_daily_attendance.original_status ELSE EXCLUDED.original_status END,
    effective_dismissal_time = CASE WHEN asp_daily_attendance.is_manual_override
      THEN asp_daily_attendance.effective_dismissal_time ELSE EXCLUDED.effective_dismissal_time END,
    is_manual_override = asp_daily_attendance.is_manual_override OR EXCLUDED.is_manual_override,
    applied_rule_ids = CASE WHEN asp_daily_attendance.is_manual_override
      THEN asp_daily_attendance.applied_rule_ids ELSE EXCLUDED.applied_rule_ids END,
    modified_by = CASE WHEN asp_daily_attendance.is_manual_override
      THEN asp_daily_attendance.modified_by ELSE EXCLUDED.modified_by END,
    materialized_at = EXCLUDED.materialized_at,
    updated_by = auth.uid();

  PERFORM public.asp_sync_draft_route_plan_from_attendance(p_date);
END;
$$;

ALTER FUNCTION "public"."asp_persist_materialized_attendance_and_sync_plan"("p_date" "date", "p_rows" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_prevent_cross_vehicle_duplicate"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM asp_route_stops rs
    JOIN asp_routes r ON rs.route_id = r.id
    WHERE rs.student_id = NEW.student_id
      AND r.date = (SELECT date FROM asp_routes WHERE id = NEW.route_id)
      AND rs.route_id != NEW.route_id
      AND rs.id IS DISTINCT FROM NEW.id
  ) THEN
    RAISE EXCEPTION 'Student % is already assigned to another vehicle on this date', NEW.student_id;
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."asp_prevent_cross_vehicle_duplicate"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_remove_route_stop"("p_stop_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_route_id uuid;
  v_plan_status text;
  v_route_status text;
BEGIN
  PERFORM public.asp_require_rpc_role(false);
  SELECT route.id, route.status, plan.status INTO v_route_id, v_route_status, v_plan_status
  FROM asp_route_stops stop
  JOIN asp_routes route ON route.id = stop.route_id
  JOIN asp_route_plans plan ON plan.id = route.plan_id
  WHERE stop.id = p_stop_id FOR UPDATE OF route;
  IF NOT FOUND OR v_plan_status <> 'draft' OR v_route_status = 'completed' THEN RAISE EXCEPTION 'Route is not editable'; END IF;
  PERFORM public.asp_write_rpc_audit('route_stop', p_stop_id, 'delete', jsonb_build_object('route_id', v_route_id));
  DELETE FROM asp_route_stops WHERE id = p_stop_id;
  PERFORM public.asp_resequence_route_stops_internal(v_route_id);
  RETURN p_stop_id;
END;
$$;

ALTER FUNCTION "public"."asp_remove_route_stop"("p_stop_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_remove_staff_assignment_for_vehicle_date_role"("p_date" "date", "p_vehicle_id" "uuid", "p_role" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_assignment_id uuid;
BEGIN
  PERFORM public.asp_require_rpc_role(false);
  IF p_role NOT IN ('driver', 'helper') THEN RAISE EXCEPTION 'Invalid staff role'; END IF;
  DELETE FROM asp_staff_assignments
  WHERE date = p_date AND vehicle_id = p_vehicle_id AND role = p_role
  RETURNING id INTO v_assignment_id;
  UPDATE asp_routes route SET
    driver_name_snapshot = CASE WHEN p_role = 'driver' THEN NULL ELSE route.driver_name_snapshot END,
    helper_name_snapshot = CASE WHEN p_role = 'helper' THEN NULL ELSE route.helper_name_snapshot END,
    updated_by = auth.uid()
  WHERE route.date = p_date AND route.vehicle_id = p_vehicle_id AND route.status <> 'completed';
  IF v_assignment_id IS NOT NULL THEN
    PERFORM public.asp_write_rpc_audit('staff_assignment', v_assignment_id, 'delete', jsonb_build_object('role', p_role, 'vehicle_id', p_vehicle_id));
  END IF;
  RETURN v_assignment_id;
END;
$$;

ALTER FUNCTION "public"."asp_remove_staff_assignment_for_vehicle_date_role"("p_date" "date", "p_vehicle_id" "uuid", "p_role" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_reopen_route_plan"("p_plan_id" "uuid", "p_reason" "text") RETURNS "public"."asp_route_plans"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_plan asp_route_plans%ROWTYPE;
BEGIN
  PERFORM public.asp_require_rpc_role(false);
  IF NULLIF(trim(p_reason), '') IS NULL THEN RAISE EXCEPTION 'Reopen reason is required'; END IF;
  UPDATE asp_route_plans SET
    status = 'draft', finalized_at = NULL, finalized_by = NULL, updated_by = auth.uid()
  WHERE id = p_plan_id AND status = 'finalized'
  RETURNING * INTO v_plan;
  IF NOT FOUND THEN RAISE EXCEPTION 'Finalized route plan not found'; END IF;
  UPDATE asp_routes SET status = 'draft', updated_by = auth.uid() WHERE plan_id = p_plan_id;
  PERFORM public.asp_write_rpc_audit('route_plan', p_plan_id, 'update', jsonb_build_object('reopened', true, 'reason', p_reason));
  RETURN v_plan;
END;
$$;

ALTER FUNCTION "public"."asp_reopen_route_plan"("p_plan_id" "uuid", "p_reason" "text") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_reorder_route_stops"("p_route_id" "uuid", "p_stop_ids" "uuid"[]) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_plan_status text;
  v_route_status text;
  v_count integer;
  v_offset integer;
BEGIN
  PERFORM public.asp_require_rpc_role(false);
  SELECT plan.status, route.status INTO v_plan_status, v_route_status
  FROM asp_routes route JOIN asp_route_plans plan ON plan.id = route.plan_id
  WHERE route.id = p_route_id FOR UPDATE OF route;
  IF NOT FOUND OR v_plan_status <> 'draft' OR v_route_status = 'completed' THEN RAISE EXCEPTION 'Route is not editable'; END IF;
  SELECT COUNT(*)::integer INTO v_count FROM asp_route_stops WHERE route_id = p_route_id;
  IF v_count <> COALESCE(cardinality(p_stop_ids), 0)
     OR v_count <> (SELECT COUNT(DISTINCT id)::integer FROM unnest(COALESCE(p_stop_ids, ARRAY[]::uuid[])) AS item(id))
     OR EXISTS (SELECT 1 FROM unnest(COALESCE(p_stop_ids, ARRAY[]::uuid[])) id WHERE NOT EXISTS (
       SELECT 1 FROM asp_route_stops stop WHERE stop.id = id AND stop.route_id = p_route_id
     )) THEN RAISE EXCEPTION 'Reorder must include every route stop exactly once'; END IF;
  SELECT COALESCE(MAX(order_index), 0) + v_count + 100
  INTO v_offset
  FROM asp_route_stops
  WHERE route_id = p_route_id;
  UPDATE asp_route_stops stop SET order_index = v_offset + ordered.position
  FROM (SELECT id, ordinality::integer AS position FROM unnest(p_stop_ids) WITH ORDINALITY AS item(id, ordinality)) ordered
  WHERE stop.id = ordered.id;
  UPDATE asp_route_stops stop SET order_index = ordered.position, updated_by = auth.uid()
  FROM (SELECT id, ordinality::integer AS position FROM unnest(p_stop_ids) WITH ORDINALITY AS item(id, ordinality)) ordered
  WHERE stop.id = ordered.id;
  PERFORM public.asp_write_rpc_audit('route', p_route_id, 'update', jsonb_build_object('ordered_stop_ids', p_stop_ids));
  RETURN v_count;
END;
$$;

ALTER FUNCTION "public"."asp_reorder_route_stops"("p_route_id" "uuid", "p_stop_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_replace_route_plan_snapshot"("p_plan_date" "date", "p_students" "jsonb") RETURNS "public"."asp_route_plans"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_plan asp_route_plans%ROWTYPE;
BEGIN
  PERFORM public.asp_require_rpc_role(false);

  SELECT * INTO v_plan FROM asp_route_plans WHERE plan_date = p_plan_date FOR UPDATE;
  IF FOUND AND (v_plan.status <> 'draft' OR EXISTS (SELECT 1 FROM asp_routes WHERE plan_id = v_plan.id)) THEN
    RAISE EXCEPTION 'Route plan snapshot cannot be replaced';
  END IF;

  IF NOT FOUND THEN
    INSERT INTO asp_route_plans(plan_date, generated_by, created_by, updated_by)
    VALUES (p_plan_date, auth.uid(), auth.uid(), auth.uid())
    RETURNING * INTO v_plan;
  END IF;

  DELETE FROM asp_route_plan_students WHERE plan_id = v_plan.id;
  INSERT INTO asp_route_plan_students(
    plan_id, student_id, school_id, attendance_status, drop_off_only, needs_booster,
    student_name_snapshot, school_name_snapshot, created_by, updated_by
  )
  SELECT
    v_plan.id, row.student_id, row.school_id, row.attendance_status,
    COALESCE(row.drop_off_only, false), COALESCE(row.needs_booster, false),
    row.student_name_snapshot, row.school_name_snapshot, auth.uid(), auth.uid()
  FROM jsonb_to_recordset(COALESCE(p_students, '[]'::jsonb)) AS row(
    student_id uuid,
    school_id uuid,
    attendance_status text,
    drop_off_only boolean,
    needs_booster boolean,
    student_name_snapshot text,
    school_name_snapshot text
  );

  UPDATE asp_route_plans plan SET
    present_count = counts.present_count,
    routable_count = counts.routable_count,
    drop_off_count = counts.drop_off_count,
    absent_count = counts.absent_count,
    school_count = counts.school_count,
    generated_at = now(),
    generated_by = auth.uid(),
    updated_by = auth.uid()
  FROM (
    SELECT
      COUNT(*) FILTER (WHERE attendance_status IN ('P', 'E', 'ED'))::integer AS present_count,
      COUNT(*) FILTER (WHERE attendance_status IN ('P', 'E', 'ED') AND NOT drop_off_only AND school_id IS NOT NULL)::integer AS routable_count,
      COUNT(*) FILTER (WHERE attendance_status IN ('P', 'E', 'ED') AND drop_off_only)::integer AS drop_off_count,
      COUNT(*) FILTER (WHERE attendance_status = 'A')::integer AS absent_count,
      COUNT(DISTINCT school_id) FILTER (WHERE attendance_status IN ('P', 'E', 'ED') AND NOT drop_off_only AND school_id IS NOT NULL)::integer AS school_count
    FROM asp_route_plan_students WHERE plan_id = v_plan.id
  ) counts
  WHERE plan.id = v_plan.id
  RETURNING plan.* INTO v_plan;

  PERFORM public.asp_write_rpc_audit('route_plan', v_plan.id, 'update', jsonb_build_object('snapshot_replaced', true));
  RETURN v_plan;
END;
$$;

ALTER FUNCTION "public"."asp_replace_route_plan_snapshot"("p_plan_date" "date", "p_students" "jsonb") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_reposition_route_stop_seat"("p_stop_id" "uuid", "p_seat_number" integer) RETURNS "public"."asp_route_stops"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_stop asp_route_stops%ROWTYPE;
  v_route asp_routes%ROWTYPE;
  v_plan_status text;
  v_original_seat integer;
  v_occupant_id uuid;
  v_parking_seat integer;
BEGIN
  PERFORM public.asp_require_rpc_role(false);
  IF p_seat_number IS NULL OR p_seat_number < 1 THEN
    RAISE EXCEPTION 'Seat number must be a positive integer';
  END IF;
  SELECT * INTO v_stop FROM asp_route_stops WHERE id = p_stop_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Route stop not found'; END IF;
  SELECT * INTO v_route FROM asp_routes WHERE id = v_stop.route_id FOR UPDATE;
  SELECT status INTO v_plan_status FROM asp_route_plans WHERE id = v_route.plan_id;
  IF v_plan_status <> 'draft' OR v_route.status = 'completed' THEN RAISE EXCEPTION 'Route is not editable'; END IF;

  v_original_seat := v_stop.seat_number;
  IF v_original_seat = p_seat_number THEN RETURN v_stop; END IF;

  SELECT id INTO v_occupant_id FROM asp_route_stops
  WHERE route_id = v_route.id AND seat_number = p_seat_number AND id <> p_stop_id;

  -- Phase 1: park above any real seat so the original seat is free for the
  -- swap partner. Positive temp offset keeps the seat_number > 0 CHECK valid,
  -- matching the idiom in asp_resequence_route_stops_internal.
  SELECT COALESCE(MAX(seat_number), 0) + 100 INTO v_parking_seat
  FROM asp_route_stops WHERE route_id = v_route.id;
  UPDATE asp_route_stops SET seat_number = v_parking_seat, updated_by = auth.uid() WHERE id = p_stop_id;

  IF v_occupant_id IS NOT NULL THEN
    -- Phase 2: swap partner takes the freed original seat.
    UPDATE asp_route_stops SET seat_number = v_original_seat, updated_by = auth.uid() WHERE id = v_occupant_id;
  END IF;

  -- Phase 3: land on the requested seat.
  UPDATE asp_route_stops SET seat_number = p_seat_number, updated_by = auth.uid()
  WHERE id = p_stop_id
  RETURNING * INTO v_stop;

  PERFORM public.asp_write_rpc_audit('route_stop', p_stop_id, 'update',
    jsonb_build_object('seat_number', p_seat_number, 'swapped_with', v_occupant_id));
  RETURN v_stop;
END;
$$;

ALTER FUNCTION "public"."asp_reposition_route_stop_seat"("p_stop_id" "uuid", "p_seat_number" integer) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_require_rpc_role"("p_allow_staff" boolean DEFAULT false) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
END;
$$;

ALTER FUNCTION "public"."asp_require_rpc_role"("p_allow_staff" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_resequence_route_stops_internal"("p_route_id" "uuid") RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
  UPDATE asp_route_stops stop SET order_index = ranked.position
  FROM (
    SELECT id, row_number() OVER (
      ORDER BY CASE WHEN trim(stop_order) ~ '^\d+(\.\d+)?$' THEN trim(stop_order)::numeric END,
        NULLIF(lower(trim(stop_order)), ''), order_index, seat_number
    )::integer AS position
    FROM asp_route_stops WHERE route_id = p_route_id
  ) ranked
  WHERE stop.id = ranked.id AND stop.order_index IS DISTINCT FROM ranked.position;

$_$;

ALTER FUNCTION "public"."asp_resequence_route_stops_internal"("p_route_id" "uuid") OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_daily_attendance" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "student_id" "uuid" NOT NULL,
    "date" "date" NOT NULL,
    "status" "text" NOT NULL,
    "original_status" "text",
    "effective_dismissal_time" time without time zone,
    "is_manual_override" boolean DEFAULT false NOT NULL,
    "applied_rule_ids" "uuid"[],
    "modified_by" "text" DEFAULT 'system'::"text" NOT NULL,
    "materialized_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "resolved_status" "text",
    "resolved_dismissal_time" time without time zone,
    "needs_booster" boolean,
    CONSTRAINT "asp_daily_attendance_resolved_status_check" CHECK (("resolved_status" = ANY (ARRAY['P'::"text", 'A'::"text", 'N'::"text", 'E'::"text", 'ED'::"text", 'D'::"text"]))),
    CONSTRAINT "asp_daily_attendance_status_check" CHECK (("status" = ANY (ARRAY['P'::"text", 'A'::"text", 'N'::"text", 'E'::"text", 'ED'::"text", 'D'::"text"])))
);

ALTER TABLE "public"."asp_daily_attendance" OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_save_attendance_override_and_sync_plan"("p_student_id" "uuid", "p_date" "date", "p_status" "text", "p_effective_dismissal_time" time without time zone) RETURNS "public"."asp_daily_attendance"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_attendance asp_daily_attendance%ROWTYPE;
BEGIN
  PERFORM public.asp_require_rpc_role();
  IF p_status IS NULL OR p_status NOT IN ('P', 'A', 'N', 'E', 'ED', 'D') THEN
    RAISE EXCEPTION 'Invalid attendance status';
  END IF;

  INSERT INTO asp_daily_attendance(
    student_id, date, status, original_status, effective_dismissal_time, is_manual_override,
    applied_rule_ids, modified_by, resolved_status, resolved_dismissal_time, created_by, updated_by
  ) VALUES (
    p_student_id, p_date, p_status, p_status, p_effective_dismissal_time, true,
    ARRAY[]::uuid[], 'manual', p_status, p_effective_dismissal_time, auth.uid(), auth.uid()
  )
  ON CONFLICT (student_id, date) DO UPDATE SET
    status = EXCLUDED.status,
    effective_dismissal_time = EXCLUDED.effective_dismissal_time,
    is_manual_override = true,
    modified_by = 'manual',
    resolved_status = EXCLUDED.resolved_status,
    resolved_dismissal_time = EXCLUDED.resolved_dismissal_time,
    materialized_at = now(),
    updated_by = auth.uid()
  RETURNING * INTO v_attendance;

  PERFORM public.asp_sync_draft_route_plan_from_attendance(p_date);
  PERFORM public.asp_write_rpc_audit(
    'attendance', v_attendance.id, 'update',
    jsonb_build_object('student_id', p_student_id, 'date', p_date, 'status', p_status,
      'dismissal_time', p_effective_dismissal_time)
  );
  RETURN v_attendance;
END;
$$;

ALTER FUNCTION "public"."asp_save_attendance_override_and_sync_plan"("p_student_id" "uuid", "p_date" "date", "p_status" "text", "p_effective_dismissal_time" time without time zone) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_set_route_stop_responsible_staff"("p_stop_id" "uuid", "p_staff_id" "uuid") RETURNS "public"."asp_route_stops"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_stop asp_route_stops%ROWTYPE;
  v_date date;
  v_plan_status text;
  v_route_status text;
BEGIN
  PERFORM public.asp_require_rpc_role(false);
  SELECT * INTO v_stop FROM asp_route_stops WHERE id = p_stop_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Route stop not found'; END IF;
  SELECT route.date, route.status, plan.status INTO v_date, v_route_status, v_plan_status
  FROM asp_routes route JOIN asp_route_plans plan ON plan.id = route.plan_id
  WHERE route.id = v_stop.route_id;
  IF v_plan_status <> 'draft' OR v_route_status = 'completed' THEN RAISE EXCEPTION 'Route is not editable'; END IF;
  IF p_staff_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM asp_staff staff JOIN asp_staff_availability availability ON availability.staff_id = staff.id
    WHERE staff.id = p_staff_id AND staff.is_active AND availability.date = v_date AND availability.is_available
  ) THEN RAISE EXCEPTION 'Responsible staff must be active and available'; END IF;
  UPDATE asp_route_stops stop SET responsible_staff_id = p_staff_id,
    responsible_staff_name_snapshot = staff.name, updated_by = auth.uid()
  FROM (SELECT 1) singleton LEFT JOIN asp_staff staff ON staff.id = p_staff_id
  WHERE stop.id = p_stop_id RETURNING stop.* INTO v_stop;
  PERFORM public.asp_write_rpc_audit('route_stop', p_stop_id, 'update', jsonb_build_object('responsible_staff_id', p_staff_id));
  RETURN v_stop;
END;
$$;

ALTER FUNCTION "public"."asp_set_route_stop_responsible_staff"("p_stop_id" "uuid", "p_staff_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_set_route_vehicle"("p_route_id" "uuid", "p_vehicle_id" "uuid") RETURNS "public"."asp_routes"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
    PERFORM public.asp_write_rpc_audit('route_stop', v_stop.id, 'delete',
      jsonb_build_object('route_id', p_route_id, 'student_id', v_stop.student_id,
        'vehicle_id', p_vehicle_id));
  END LOOP;

  PERFORM public.asp_resequence_route_stops_internal(p_route_id);
  PERFORM public.asp_write_rpc_audit('route', p_route_id, 'update',
    jsonb_build_object('vehicle_id', p_vehicle_id));
  RETURN v_route;
END;
$$;

ALTER FUNCTION "public"."asp_set_route_vehicle"("p_route_id" "uuid", "p_vehicle_id" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_sync_draft_route_plan_from_attendance"("p_date" "date") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_plan asp_route_plans%ROWTYPE;
  v_route_id uuid;
BEGIN
  IF p_date < public.asp_today() THEN RETURN; END IF;
  PERFORM public.asp_lock_day(p_date);
  SELECT * INTO v_plan FROM asp_route_plans
  WHERE plan_date = p_date AND status = 'draft' FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;

  INSERT INTO asp_route_plan_students(
    plan_id, student_id, school_id, attendance_status, dismissal_time, drop_off_only, needs_booster,
    student_name_snapshot, school_name_snapshot, created_by, updated_by
  )
  SELECT v_plan.id, student.id, student.school_id,
    COALESCE(attendance.resolved_status, attendance.status),
    COALESCE(attendance.resolved_dismissal_time, attendance.effective_dismissal_time),
    COALESCE(attendance.resolved_status, attendance.status) = 'D',
    COALESCE(attendance.needs_booster, age(p_date, student.date_of_birth) < interval '9 years', false),
    student.name, COALESCE(school.name, 'Unassigned school'), auth.uid(), auth.uid()
  FROM asp_daily_attendance attendance
  JOIN asp_students student ON student.id = attendance.student_id AND student.status = 'active'
  LEFT JOIN asp_schools school ON school.id = student.school_id
  WHERE attendance.date = p_date
  ON CONFLICT (plan_id, student_id) DO UPDATE SET
    school_id = EXCLUDED.school_id,
    attendance_status = EXCLUDED.attendance_status,
    dismissal_time = EXCLUDED.dismissal_time,
    drop_off_only = EXCLUDED.drop_off_only,
    needs_booster = EXCLUDED.needs_booster,
    student_name_snapshot = EXCLUDED.student_name_snapshot,
    school_name_snapshot = EXCLUDED.school_name_snapshot,
    updated_by = auth.uid();

  DELETE FROM asp_route_plan_students plan_student
  WHERE plan_student.plan_id = v_plan.id AND NOT EXISTS (
    SELECT 1 FROM asp_daily_attendance attendance
    JOIN asp_students student ON student.id = attendance.student_id AND student.status = 'active'
    WHERE attendance.date = p_date AND attendance.student_id = plan_student.student_id
  );

  -- A child who is coming after all was not removed.
  DELETE FROM asp_plan_changes change USING asp_route_plan_students plan_student
  WHERE change.plan_id = v_plan.id AND change.kind = 'removed'
    AND plan_student.plan_id = v_plan.id AND plan_student.student_id = change.subject_id
    AND plan_student.attendance_status IN ('P', 'E', 'ED') AND plan_student.school_id IS NOT NULL;

  -- Unseat anyone who is no longer collected from a school today.
  WITH unseated AS (
    DELETE FROM asp_route_stops stop USING asp_routes route
    WHERE route.id = stop.route_id AND route.plan_id = v_plan.id AND route.status <> 'completed'
      AND NOT EXISTS (
        SELECT 1 FROM asp_route_plan_students plan_student
        WHERE plan_student.plan_id = v_plan.id AND plan_student.student_id = stop.student_id
          AND plan_student.attendance_status IN ('P', 'E', 'ED')
          AND plan_student.school_id IS NOT NULL
      )
    RETURNING stop.student_id, stop.student_name_snapshot
  )
  INSERT INTO asp_plan_changes(plan_id, kind, subject_id, subject_name, detail)
  SELECT v_plan.id, 'removed', unseated.student_id, unseated.student_name_snapshot,
    public.asp_status_name(plan_student.attendance_status)
  FROM unseated LEFT JOIN asp_route_plan_students plan_student
    ON plan_student.plan_id = v_plan.id AND plan_student.student_id = unseated.student_id
  ON CONFLICT (plan_id, kind, subject_id) DO UPDATE SET detail = EXCLUDED.detail;

  INSERT INTO asp_plan_changes(plan_id, kind, subject_id, subject_name, detail)
  SELECT v_plan.id, 'time', stop.student_id, stop.student_name_snapshot,
    COALESCE(to_char(stop.dismissal_time_snapshot, 'FMHH12:MI AM'), 'no time') || ' to '
      || to_char(plan_student.dismissal_time, 'FMHH12:MI AM')
  FROM asp_route_stops stop
  JOIN asp_routes route ON route.id = stop.route_id AND route.status <> 'completed'
  JOIN asp_route_plan_students plan_student
    ON plan_student.plan_id = route.plan_id AND plan_student.student_id = stop.student_id
  WHERE route.plan_id = v_plan.id
    AND plan_student.dismissal_time IS NOT NULL
    AND plan_student.dismissal_time IS DISTINCT FROM stop.dismissal_time_snapshot
  ON CONFLICT (plan_id, kind, subject_id) DO UPDATE SET detail = EXCLUDED.detail;

  UPDATE asp_route_stops stop SET
    school_id = plan_student.school_id,
    needs_booster = plan_student.needs_booster,
    student_name_snapshot = plan_student.student_name_snapshot,
    school_name_snapshot = plan_student.school_name_snapshot,
    school_address_snapshot = school.address,
    dismissal_time_snapshot = COALESCE(plan_student.dismissal_time, school.standard_dismissal_time),
    updated_by = auth.uid()
  FROM asp_route_plan_students plan_student
  JOIN asp_schools school ON school.id = plan_student.school_id, asp_routes route
  WHERE plan_student.plan_id = v_plan.id AND plan_student.student_id = stop.student_id
    AND route.id = stop.route_id AND route.plan_id = v_plan.id AND route.status <> 'completed';

  UPDATE asp_route_plans plan SET
    present_count = counts.present_count,
    routable_count = counts.routable_count,
    drop_off_count = counts.drop_off_count,
    absent_count = counts.absent_count,
    school_count = counts.school_count,
    generated_at = now(),
    updated_by = auth.uid()
  FROM (
    SELECT
      COUNT(*) FILTER (WHERE is_present)::integer AS present_count,
      COUNT(*) FILTER (WHERE is_present AND school_id IS NOT NULL)::integer AS routable_count,
      COUNT(*) FILTER (WHERE attendance_status = 'D')::integer AS drop_off_count,
      COUNT(*) FILTER (WHERE attendance_status = 'A')::integer AS absent_count,
      COUNT(DISTINCT school_id) FILTER (WHERE is_present)::integer AS school_count
    FROM (
      SELECT *, attendance_status IN ('P', 'E', 'ED') AS is_present
      FROM asp_route_plan_students WHERE plan_id = v_plan.id
    ) students
  ) counts
  WHERE plan.id = v_plan.id;

  FOR v_route_id IN SELECT id FROM asp_routes WHERE plan_id = v_plan.id LOOP
    PERFORM public.asp_resequence_route_stops_internal(v_route_id);
  END LOOP;
END;
$$;

ALTER FUNCTION "public"."asp_sync_draft_route_plan_from_attendance"("p_date" "date") OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_staff_assignments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "staff_id" "uuid" NOT NULL,
    "date" "date" NOT NULL,
    "vehicle_id" "uuid" NOT NULL,
    "role" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    CONSTRAINT "asp_staff_assignments_role_check" CHECK (("role" = ANY (ARRAY['driver'::"text", 'helper'::"text"])))
);

ALTER TABLE "public"."asp_staff_assignments" OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_upsert_staff_assignment_for_vehicle_date"("p_staff_id" "uuid", "p_date" "date", "p_vehicle_id" "uuid", "p_role" "text") RETURNS "public"."asp_staff_assignments"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_assignment asp_staff_assignments%ROWTYPE;
BEGIN
  PERFORM public.asp_require_rpc_role(false);
  IF p_role NOT IN ('driver', 'helper') THEN RAISE EXCEPTION 'Invalid staff role'; END IF;
  DELETE FROM asp_staff_assignments WHERE staff_id = p_staff_id AND date = p_date
    AND NOT (vehicle_id = p_vehicle_id AND role = p_role);
  INSERT INTO asp_staff_assignments(staff_id, date, vehicle_id, role, created_by, updated_by)
  VALUES (p_staff_id, p_date, p_vehicle_id, p_role, auth.uid(), auth.uid())
  ON CONFLICT (date, vehicle_id, role) DO UPDATE SET staff_id = EXCLUDED.staff_id, updated_by = auth.uid()
  RETURNING * INTO v_assignment;
  UPDATE asp_routes route SET
    driver_name_snapshot = CASE WHEN p_role = 'driver' THEN staff.name ELSE route.driver_name_snapshot END,
    helper_name_snapshot = CASE WHEN p_role = 'helper' THEN staff.name ELSE route.helper_name_snapshot END,
    updated_by = auth.uid()
  FROM asp_staff staff
  WHERE route.date = p_date AND route.vehicle_id = p_vehicle_id AND route.status <> 'completed' AND staff.id = p_staff_id;
  PERFORM public.asp_write_rpc_audit('staff_assignment', v_assignment.id, 'update', jsonb_build_object('role', p_role, 'vehicle_id', p_vehicle_id));
  RETURN v_assignment;
END;
$$;

ALTER FUNCTION "public"."asp_upsert_staff_assignment_for_vehicle_date"("p_staff_id" "uuid", "p_date" "date", "p_vehicle_id" "uuid", "p_role" "text") OWNER TO "postgres";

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

  -- Staff capabilities must include the assigned role
  IF NOT EXISTS (
    SELECT 1 FROM asp_staff
    WHERE id = NEW.staff_id AND NEW.role = ANY(capabilities)
  ) THEN
    RAISE EXCEPTION 'Staff member does not have the % capability', NEW.role;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."asp_validate_staff_assignment"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."asp_write_rpc_audit"("p_entity_type" "text", "p_entity_id" "uuid", "p_action" "text", "p_changes" "jsonb") RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  INSERT INTO public.asp_audit_events(entity_type, entity_id, action, changes, performed_by)
  VALUES (p_entity_type, p_entity_id, p_action, p_changes, auth.uid());
$$;

ALTER FUNCTION "public"."asp_write_rpc_audit"("p_entity_type" "text", "p_entity_id" "uuid", "p_action" "text", "p_changes" "jsonb") OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_audit_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "entity_type" "text" NOT NULL,
    "entity_id" "uuid" NOT NULL,
    "action" "text" NOT NULL,
    "changes" "jsonb",
    "performed_by" "uuid",
    "performed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "asp_audit_events_action_check" CHECK (("action" = ANY (ARRAY['create'::"text", 'update'::"text", 'delete'::"text"])))
);

ALTER TABLE "public"."asp_audit_events" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_calendar_rules" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "rule_type" "text" NOT NULL,
    "target_type" "text" NOT NULL,
    "target_student_id" "uuid",
    "target_school_id" "uuid",
    "target_name" "text",
    "start_date" "date" NOT NULL,
    "end_date" "date" NOT NULL,
    "days_of_week" "text"[],
    "switch_from_to" "text",
    "description" "text",
    "start_week" "text",
    "early_dismissal_time" time without time zone,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    CONSTRAINT "asp_calendar_rules_check" CHECK (("end_date" >= "start_date")),
    CONSTRAINT "asp_calendar_rules_check1" CHECK (((("target_type" = 'all'::"text") AND ("target_student_id" IS NULL) AND ("target_school_id" IS NULL)) OR (("target_type" = 'school'::"text") AND ("target_school_id" IS NOT NULL) AND ("target_student_id" IS NULL)) OR (("target_type" = 'student'::"text") AND ("target_student_id" IS NOT NULL) AND ("target_school_id" IS NULL)))),
    CONSTRAINT "asp_calendar_rules_rule_type_check" CHECK (("rule_type" = ANY (ARRAY['District-Wide Break'::"text", 'District Pro-D Day'::"text", 'School-Specific Holiday'::"text", 'School Pro-D Day'::"text", 'Early Dismissal'::"text", 'Student Temporary Absence'::"text", 'Student Recurring Schedule'::"text", 'Attends Every Other Week'::"text", 'Temporary Day Switch'::"text", 'Extra Pickup Day'::"text"]))),
    CONSTRAINT "asp_calendar_rules_start_week_check" CHECK ((("start_week" = ANY (ARRAY['Absent'::"text", 'Present'::"text"])) OR ("start_week" IS NULL))),
    CONSTRAINT "asp_calendar_rules_target_type_check" CHECK (("target_type" = ANY (ARRAY['all'::"text", 'school'::"text", 'student'::"text"])))
);

ALTER TABLE "public"."asp_calendar_rules" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_distance_cache" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "provider" "text" NOT NULL,
    "origin_lat_lng" "text" NOT NULL,
    "destination_lat_lng" "text" NOT NULL,
    "travel_mode" "text" DEFAULT 'driving'::"text" NOT NULL,
    "distance_km" numeric NOT NULL,
    "duration_min" numeric NOT NULL,
    "cached_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."asp_distance_cache" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_enrollments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "student_id" "uuid" NOT NULL,
    "start_date" "date" NOT NULL,
    "end_date" "date",
    "contract_days" "text"[] NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "drop_off_days" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    CONSTRAINT "asp_enrollments_contract_days_check" CHECK ((("contract_days" <@ ARRAY['Mon'::"text", 'Tue'::"text", 'Wed'::"text", 'Thu'::"text", 'Fri'::"text"]) AND ("cardinality"("contract_days") >= 1))),
    CONSTRAINT "asp_enrollments_drop_off_days_in_contract" CHECK (("drop_off_days" <@ "contract_days")),
    CONSTRAINT "asp_enrollments_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'active'::"text", 'cancelled'::"text"])))
);

ALTER TABLE "public"."asp_enrollments" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_guardians" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "student_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "phone" "text",
    "email" "text",
    "is_primary" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid"
);

ALTER TABLE "public"."asp_guardians" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_plan_changes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "plan_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "subject_id" "uuid" NOT NULL,
    "subject_name" "text" NOT NULL,
    "detail" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "asp_plan_changes_kind_check" CHECK (("kind" = ANY (ARRAY['removed'::"text", 'time'::"text", 'unseated'::"text", 'staff'::"text", 'vehicle'::"text"])))
);

ALTER TABLE "public"."asp_plan_changes" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_route_plan_students" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "plan_id" "uuid" NOT NULL,
    "student_id" "uuid" NOT NULL,
    "school_id" "uuid",
    "attendance_status" "text" NOT NULL,
    "drop_off_only" boolean DEFAULT false NOT NULL,
    "needs_booster" boolean DEFAULT false NOT NULL,
    "student_name_snapshot" "text" NOT NULL,
    "school_name_snapshot" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "dismissal_time" time without time zone,
    CONSTRAINT "asp_route_plan_students_attendance_status_check" CHECK (("attendance_status" = ANY (ARRAY['P'::"text", 'A'::"text", 'N'::"text", 'E'::"text", 'ED'::"text", 'D'::"text"])))
);

ALTER TABLE "public"."asp_route_plan_students" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_schools" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "address" "text",
    "standard_dismissal_time" time without time zone DEFAULT '15:00:00'::time without time zone,
    "early_dismissal_time" time without time zone DEFAULT '14:00:00'::time without time zone,
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "lat" numeric,
    "lng" numeric,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "weekday_dismissal_times" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    CONSTRAINT "asp_schools_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'inactive'::"text"]))),
    CONSTRAINT "asp_schools_weekday_dismissal_times_check" CHECK (("jsonb_typeof"("weekday_dismissal_times") = 'object'::"text"))
);

ALTER TABLE "public"."asp_schools" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_settings" (
    "key" "text" NOT NULL,
    "value" "jsonb" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_by" "uuid"
);

ALTER TABLE "public"."asp_settings" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_staff" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "capabilities" "text"[] NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "staff_member_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "standing_days" "text"[] DEFAULT '{Mon,Tue,Wed,Thu,Fri}'::"text"[] NOT NULL,
    CONSTRAINT "asp_staff_has_a_role" CHECK (("cardinality"("capabilities") >= 1)),
    CONSTRAINT "asp_staff_standing_days_check" CHECK (("standing_days" <@ ARRAY['Mon'::"text", 'Tue'::"text", 'Wed'::"text", 'Thu'::"text", 'Fri'::"text"]))
);

ALTER TABLE "public"."asp_staff" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_staff_availability" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "staff_id" "uuid" NOT NULL,
    "date" "date" NOT NULL,
    "is_available" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid"
);

ALTER TABLE "public"."asp_staff_availability" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_students" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "name_normalized" "text" GENERATED ALWAYS AS ("lower"(TRIM(BOTH FROM "name"))) STORED,
    "school_id" "uuid",
    "date_of_birth" "date",
    "home_address" "text",
    "drop_off_only" boolean DEFAULT false NOT NULL,
    "dismissal_time" time without time zone,
    "early_dismissal_time" time without time zone,
    "first_pickup_date" "date",
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "comments_pickup" "text",
    "comments_dropoff" "text",
    "member_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "uses_home_drop_off" boolean DEFAULT false NOT NULL,
    CONSTRAINT "asp_students_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'pending'::"text", 'former'::"text"])))
);

ALTER TABLE "public"."asp_students" OWNER TO "postgres";

COMMENT ON COLUMN "public"."asp_students"."drop_off_only" IS 'Replaced by asp_enrollments.drop_off_days. Kept for its history; the app no longer reads it.';

CREATE TABLE IF NOT EXISTS "public"."asp_sync_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "event_type" "text" NOT NULL,
    "source_system" "text" NOT NULL,
    "student_id" "uuid",
    "member_id" "uuid",
    "payload" "jsonb",
    "reviewed" boolean DEFAULT false NOT NULL,
    "reviewed_by" "uuid",
    "reviewed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE "public"."asp_sync_events" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."asp_vehicles" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "total_seats" integer NOT NULL,
    "kids_seats" integer NOT NULL,
    "booster_seats" integer DEFAULT 0 NOT NULL,
    "license_plate" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    "is_walking" boolean DEFAULT false NOT NULL,
    "is_automatic" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "default_driver_id" "uuid",
    "default_helper_id" "uuid"
);

ALTER TABLE "public"."asp_vehicles" OWNER TO "postgres";

COMMENT ON COLUMN "public"."asp_vehicles"."is_automatic" IS 'Whether each new day starts with a trip for it.';

CREATE TABLE IF NOT EXISTS "public"."asp_waitlist" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "child_name" "text" NOT NULL,
    "date_of_birth" "date",
    "school_name" "text",
    "parent_name" "text",
    "parent_email" "text",
    "parent_phone" "text",
    "intended_days" "text"[],
    "waitlisted_on" "date" DEFAULT CURRENT_DATE NOT NULL,
    "status" "text" DEFAULT 'waiting'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "created_by" "uuid",
    "updated_by" "uuid",
    CONSTRAINT "asp_waitlist_status_check" CHECK (("status" = ANY (ARRAY['waiting'::"text", 'offered'::"text", 'enrolled'::"text", 'declined'::"text"])))
);

ALTER TABLE "public"."asp_waitlist" OWNER TO "postgres";

ALTER TABLE ONLY "public"."asp_audit_events"
    ADD CONSTRAINT "asp_audit_events_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_calendar_rules"
    ADD CONSTRAINT "asp_calendar_rules_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_daily_attendance"
    ADD CONSTRAINT "asp_daily_attendance_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_daily_attendance"
    ADD CONSTRAINT "asp_daily_attendance_student_id_date_key" UNIQUE ("student_id", "date");

ALTER TABLE ONLY "public"."asp_distance_cache"
    ADD CONSTRAINT "asp_distance_cache_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_distance_cache"
    ADD CONSTRAINT "asp_distance_cache_provider_origin_lat_lng_destination_lat__key" UNIQUE ("provider", "origin_lat_lng", "destination_lat_lng", "travel_mode");

ALTER TABLE ONLY "public"."asp_enrollments"
    ADD CONSTRAINT "asp_enrollments_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_guardians"
    ADD CONSTRAINT "asp_guardians_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_plan_changes"
    ADD CONSTRAINT "asp_plan_changes_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_plan_changes"
    ADD CONSTRAINT "asp_plan_changes_plan_id_kind_subject_id_key" UNIQUE ("plan_id", "kind", "subject_id");

ALTER TABLE ONLY "public"."asp_route_exports"
    ADD CONSTRAINT "asp_route_exports_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_route_exports"
    ADD CONSTRAINT "asp_route_exports_route_id_version_key" UNIQUE ("route_id", "version");

ALTER TABLE ONLY "public"."asp_route_plan_students"
    ADD CONSTRAINT "asp_route_plan_students_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_route_plan_students"
    ADD CONSTRAINT "asp_route_plan_students_plan_id_student_id_key" UNIQUE ("plan_id", "student_id");

ALTER TABLE ONLY "public"."asp_route_plans"
    ADD CONSTRAINT "asp_route_plans_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_route_plans"
    ADD CONSTRAINT "asp_route_plans_plan_date_key" UNIQUE ("plan_date");

ALTER TABLE ONLY "public"."asp_route_stops"
    ADD CONSTRAINT "asp_route_stops_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_route_stops"
    ADD CONSTRAINT "asp_route_stops_route_id_seat_number_key" UNIQUE ("route_id", "seat_number");

ALTER TABLE ONLY "public"."asp_route_stops"
    ADD CONSTRAINT "asp_route_stops_route_id_student_id_key" UNIQUE ("route_id", "student_id");

ALTER TABLE ONLY "public"."asp_routes"
    ADD CONSTRAINT "asp_routes_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_schools"
    ADD CONSTRAINT "asp_schools_name_key" UNIQUE ("name");

ALTER TABLE ONLY "public"."asp_schools"
    ADD CONSTRAINT "asp_schools_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_settings"
    ADD CONSTRAINT "asp_settings_pkey" PRIMARY KEY ("key");

ALTER TABLE ONLY "public"."asp_staff_assignments"
    ADD CONSTRAINT "asp_staff_assignments_date_vehicle_id_role_key" UNIQUE ("date", "vehicle_id", "role");

ALTER TABLE ONLY "public"."asp_staff_assignments"
    ADD CONSTRAINT "asp_staff_assignments_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_staff_assignments"
    ADD CONSTRAINT "asp_staff_assignments_staff_id_date_key" UNIQUE ("staff_id", "date");

ALTER TABLE ONLY "public"."asp_staff_availability"
    ADD CONSTRAINT "asp_staff_availability_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_staff_availability"
    ADD CONSTRAINT "asp_staff_availability_staff_id_date_key" UNIQUE ("staff_id", "date");

ALTER TABLE ONLY "public"."asp_staff"
    ADD CONSTRAINT "asp_staff_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_students"
    ADD CONSTRAINT "asp_students_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_sync_events"
    ADD CONSTRAINT "asp_sync_events_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_vehicles"
    ADD CONSTRAINT "asp_vehicles_license_plate_key" UNIQUE ("license_plate");

ALTER TABLE ONLY "public"."asp_vehicles"
    ADD CONSTRAINT "asp_vehicles_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_waitlist"
    ADD CONSTRAINT "asp_waitlist_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."asp_enrollments"
    ADD CONSTRAINT "no_overlapping_active_enrollments" EXCLUDE USING "gist" ("student_id" WITH =, "daterange"("start_date", COALESCE("end_date", 'infinity'::"date"), '[]'::"text") WITH &&) WHERE (("status" = 'active'::"text"));

CREATE UNIQUE INDEX "asp_routes_legacy_date_vehicle_id_key" ON "public"."asp_routes" USING "btree" ("date", "vehicle_id") WHERE (("plan_id" IS NULL) AND ("vehicle_id" IS NOT NULL));

CREATE UNIQUE INDEX "asp_routes_plan_id_run_number_key" ON "public"."asp_routes" USING "btree" ("plan_id", "run_number") WHERE ("plan_id" IS NOT NULL);

CREATE INDEX "idx_asp_routes_plan_id_status" ON "public"."asp_routes" USING "btree" ("plan_id", "status");

CREATE INDEX "idx_asp_students_name_normalized" ON "public"."asp_students" USING "btree" ("name_normalized");

CREATE OR REPLACE TRIGGER "asp_trim_drop_off_days" BEFORE INSERT OR UPDATE ON "public"."asp_enrollments" FOR EACH ROW EXECUTE FUNCTION "public"."asp_trim_drop_off_days"();

CREATE OR REPLACE TRIGGER "check_cross_vehicle_duplicate" BEFORE INSERT OR UPDATE ON "public"."asp_route_stops" FOR EACH ROW EXECUTE FUNCTION "public"."asp_prevent_cross_vehicle_duplicate"();

CREATE OR REPLACE TRIGGER "check_staff_assignment_validity" BEFORE INSERT OR UPDATE ON "public"."asp_staff_assignments" FOR EACH ROW EXECUTE FUNCTION "public"."asp_validate_staff_assignment"();

CREATE CONSTRAINT TRIGGER "copy_vehicle_staff" AFTER INSERT OR DELETE OR UPDATE ON "public"."asp_staff_assignments" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."asp_copy_vehicle_staff"();

CREATE OR REPLACE TRIGGER "set_asp_calendar_rules_updated_at" BEFORE UPDATE ON "public"."asp_calendar_rules" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE OR REPLACE TRIGGER "set_asp_daily_attendance_updated_at" BEFORE UPDATE ON "public"."asp_daily_attendance" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE OR REPLACE TRIGGER "set_asp_enrollments_updated_at" BEFORE UPDATE ON "public"."asp_enrollments" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE OR REPLACE TRIGGER "set_asp_guardians_updated_at" BEFORE UPDATE ON "public"."asp_guardians" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE OR REPLACE TRIGGER "set_asp_route_plan_students_updated_at" BEFORE UPDATE ON "public"."asp_route_plan_students" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE OR REPLACE TRIGGER "set_asp_route_plans_updated_at" BEFORE UPDATE ON "public"."asp_route_plans" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE OR REPLACE TRIGGER "set_asp_route_stops_updated_at" BEFORE UPDATE ON "public"."asp_route_stops" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE OR REPLACE TRIGGER "set_asp_routes_updated_at" BEFORE UPDATE ON "public"."asp_routes" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE OR REPLACE TRIGGER "set_asp_schools_updated_at" BEFORE UPDATE ON "public"."asp_schools" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE OR REPLACE TRIGGER "set_asp_staff_assignments_updated_at" BEFORE UPDATE ON "public"."asp_staff_assignments" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE OR REPLACE TRIGGER "set_asp_staff_availability_updated_at" BEFORE UPDATE ON "public"."asp_staff_availability" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE OR REPLACE TRIGGER "set_asp_staff_updated_at" BEFORE UPDATE ON "public"."asp_staff" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE OR REPLACE TRIGGER "set_asp_students_updated_at" BEFORE UPDATE ON "public"."asp_students" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE OR REPLACE TRIGGER "set_asp_vehicles_updated_at" BEFORE UPDATE ON "public"."asp_vehicles" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE OR REPLACE TRIGGER "set_asp_waitlist_updated_at" BEFORE UPDATE ON "public"."asp_waitlist" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();

CREATE CONSTRAINT TRIGGER "stop_fits" AFTER INSERT OR UPDATE OF "route_id", "seat_number" ON "public"."asp_route_stops" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."asp_stop_fits"();

CREATE CONSTRAINT TRIGGER "trip_fits" AFTER UPDATE OF "vehicle_id" ON "public"."asp_routes" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."asp_trip_fits"();

CREATE CONSTRAINT TRIGGER "trip_staff_follow_seats" AFTER INSERT OR DELETE OR UPDATE ON "public"."asp_route_stops" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."asp_trip_staff_follow_seats"();

CREATE CONSTRAINT TRIGGER "trip_staff_follow_vehicle" AFTER UPDATE OF "vehicle_id" ON "public"."asp_routes" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."asp_trip_staff_follow_vehicle"();

CREATE OR REPLACE TRIGGER "vehicle_fits" AFTER UPDATE OF "kids_seats" ON "public"."asp_vehicles" FOR EACH ROW EXECUTE FUNCTION "public"."asp_vehicle_fits"();

ALTER TABLE ONLY "public"."asp_audit_events"
    ADD CONSTRAINT "asp_audit_events_performed_by_fkey" FOREIGN KEY ("performed_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_calendar_rules"
    ADD CONSTRAINT "asp_calendar_rules_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_calendar_rules"
    ADD CONSTRAINT "asp_calendar_rules_target_school_id_fkey" FOREIGN KEY ("target_school_id") REFERENCES "public"."asp_schools"("id");

ALTER TABLE ONLY "public"."asp_calendar_rules"
    ADD CONSTRAINT "asp_calendar_rules_target_student_id_fkey" FOREIGN KEY ("target_student_id") REFERENCES "public"."asp_students"("id");

ALTER TABLE ONLY "public"."asp_calendar_rules"
    ADD CONSTRAINT "asp_calendar_rules_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_daily_attendance"
    ADD CONSTRAINT "asp_daily_attendance_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_daily_attendance"
    ADD CONSTRAINT "asp_daily_attendance_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."asp_students"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."asp_daily_attendance"
    ADD CONSTRAINT "asp_daily_attendance_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_enrollments"
    ADD CONSTRAINT "asp_enrollments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_enrollments"
    ADD CONSTRAINT "asp_enrollments_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."asp_students"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."asp_enrollments"
    ADD CONSTRAINT "asp_enrollments_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_guardians"
    ADD CONSTRAINT "asp_guardians_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_guardians"
    ADD CONSTRAINT "asp_guardians_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."asp_students"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."asp_guardians"
    ADD CONSTRAINT "asp_guardians_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_plan_changes"
    ADD CONSTRAINT "asp_plan_changes_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "public"."asp_route_plans"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."asp_route_exports"
    ADD CONSTRAINT "asp_route_exports_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_route_exports"
    ADD CONSTRAINT "asp_route_exports_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "public"."asp_routes"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."asp_route_plan_students"
    ADD CONSTRAINT "asp_route_plan_students_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_route_plan_students"
    ADD CONSTRAINT "asp_route_plan_students_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "public"."asp_route_plans"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."asp_route_plan_students"
    ADD CONSTRAINT "asp_route_plan_students_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "public"."asp_schools"("id");

ALTER TABLE ONLY "public"."asp_route_plan_students"
    ADD CONSTRAINT "asp_route_plan_students_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."asp_students"("id");

ALTER TABLE ONLY "public"."asp_route_plan_students"
    ADD CONSTRAINT "asp_route_plan_students_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_route_plans"
    ADD CONSTRAINT "asp_route_plans_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_route_plans"
    ADD CONSTRAINT "asp_route_plans_finalized_by_fkey" FOREIGN KEY ("finalized_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_route_plans"
    ADD CONSTRAINT "asp_route_plans_generated_by_fkey" FOREIGN KEY ("generated_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_route_plans"
    ADD CONSTRAINT "asp_route_plans_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_route_stops"
    ADD CONSTRAINT "asp_route_stops_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_route_stops"
    ADD CONSTRAINT "asp_route_stops_responsible_staff_id_fkey" FOREIGN KEY ("responsible_staff_id") REFERENCES "public"."asp_staff"("id");

ALTER TABLE ONLY "public"."asp_route_stops"
    ADD CONSTRAINT "asp_route_stops_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "public"."asp_routes"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."asp_route_stops"
    ADD CONSTRAINT "asp_route_stops_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "public"."asp_schools"("id");

ALTER TABLE ONLY "public"."asp_route_stops"
    ADD CONSTRAINT "asp_route_stops_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."asp_students"("id");

ALTER TABLE ONLY "public"."asp_route_stops"
    ADD CONSTRAINT "asp_route_stops_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_routes"
    ADD CONSTRAINT "asp_routes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_routes"
    ADD CONSTRAINT "asp_routes_driver_staff_id_fkey" FOREIGN KEY ("driver_staff_id") REFERENCES "public"."asp_staff"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."asp_routes"
    ADD CONSTRAINT "asp_routes_exported_by_fkey" FOREIGN KEY ("exported_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_routes"
    ADD CONSTRAINT "asp_routes_helper_staff_id_fkey" FOREIGN KEY ("helper_staff_id") REFERENCES "public"."asp_staff"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."asp_routes"
    ADD CONSTRAINT "asp_routes_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "public"."asp_route_plans"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."asp_routes"
    ADD CONSTRAINT "asp_routes_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_routes"
    ADD CONSTRAINT "asp_routes_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."asp_vehicles"("id");

ALTER TABLE ONLY "public"."asp_schools"
    ADD CONSTRAINT "asp_schools_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_schools"
    ADD CONSTRAINT "asp_schools_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_settings"
    ADD CONSTRAINT "asp_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_staff_assignments"
    ADD CONSTRAINT "asp_staff_assignments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_staff_assignments"
    ADD CONSTRAINT "asp_staff_assignments_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "public"."asp_staff"("id");

ALTER TABLE ONLY "public"."asp_staff_assignments"
    ADD CONSTRAINT "asp_staff_assignments_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_staff_assignments"
    ADD CONSTRAINT "asp_staff_assignments_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "public"."asp_vehicles"("id");

ALTER TABLE ONLY "public"."asp_staff_availability"
    ADD CONSTRAINT "asp_staff_availability_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_staff_availability"
    ADD CONSTRAINT "asp_staff_availability_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "public"."asp_staff"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."asp_staff_availability"
    ADD CONSTRAINT "asp_staff_availability_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_staff"
    ADD CONSTRAINT "asp_staff_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_staff"
    ADD CONSTRAINT "asp_staff_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_students"
    ADD CONSTRAINT "asp_students_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_students"
    ADD CONSTRAINT "asp_students_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "public"."asp_schools"("id");

ALTER TABLE ONLY "public"."asp_students"
    ADD CONSTRAINT "asp_students_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_sync_events"
    ADD CONSTRAINT "asp_sync_events_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_sync_events"
    ADD CONSTRAINT "asp_sync_events_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."asp_students"("id");

ALTER TABLE ONLY "public"."asp_vehicles"
    ADD CONSTRAINT "asp_vehicles_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_vehicles"
    ADD CONSTRAINT "asp_vehicles_default_driver_id_fkey" FOREIGN KEY ("default_driver_id") REFERENCES "public"."asp_staff"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."asp_vehicles"
    ADD CONSTRAINT "asp_vehicles_default_helper_id_fkey" FOREIGN KEY ("default_helper_id") REFERENCES "public"."asp_staff"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."asp_vehicles"
    ADD CONSTRAINT "asp_vehicles_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_waitlist"
    ADD CONSTRAINT "asp_waitlist_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id");

ALTER TABLE ONLY "public"."asp_waitlist"
    ADD CONSTRAINT "asp_waitlist_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "auth"."users"("id");

ALTER TABLE "public"."asp_audit_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_calendar_rules" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_daily_attendance" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_distance_cache" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_enrollments" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_guardians" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_plan_changes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_route_exports" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_route_plan_students" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_route_plans" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_route_stops" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_routes" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_schools" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_settings" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_staff" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_staff_assignments" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_staff_availability" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_students" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_sync_events" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_vehicles" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."asp_waitlist" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owner_full_attendance" ON "public"."asp_daily_attendance" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_calendar_rules" ON "public"."asp_calendar_rules" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_enrollments" ON "public"."asp_enrollments" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_guardians" ON "public"."asp_guardians" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_plan_changes" ON "public"."asp_plan_changes" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_route_exports" ON "public"."asp_route_exports" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_route_plan_students" ON "public"."asp_route_plan_students" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_route_plans" ON "public"."asp_route_plans" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_route_stops" ON "public"."asp_route_stops" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_routes" ON "public"."asp_routes" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_schools" ON "public"."asp_schools" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_settings" ON "public"."asp_settings" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_staff" ON "public"."asp_staff" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_staff_assignments" ON "public"."asp_staff_assignments" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_staff_availability" ON "public"."asp_staff_availability" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_students" ON "public"."asp_students" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_vehicles" ON "public"."asp_vehicles" USING (("public"."is_owner"()));

CREATE POLICY "owner_full_waitlist" ON "public"."asp_waitlist" USING (("public"."is_owner"()));

CREATE POLICY "owner_insert_audit_events" ON "public"."asp_audit_events" FOR INSERT WITH CHECK (("public"."is_owner"()));

CREATE POLICY "owner_read_audit_events" ON "public"."asp_audit_events" FOR SELECT USING (("public"."is_owner"()));

CREATE POLICY "owner_read_distance_cache" ON "public"."asp_distance_cache" FOR SELECT USING (("public"."is_owner"()));

CREATE POLICY "owner_read_sync_events" ON "public"."asp_sync_events" FOR SELECT USING (("public"."is_owner"()));

REVOKE ALL ON FUNCTION "public"."asp_add_child"("p_student" "jsonb", "p_enrollment" "jsonb", "p_guardians" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_add_child"("p_student" "jsonb", "p_enrollment" "jsonb", "p_guardians" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_audit_setting"("p_key" "text", "p_action" "text", "p_changes" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_audit_setting"("p_key" "text", "p_action" "text", "p_changes" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_carry_over"("p_plan_id" "uuid", "p_date" "date") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_carry_over"("p_plan_id" "uuid", "p_date" "date") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_change_attendance"("p_student_id" "uuid", "p_date" "date", "p_status" "text", "p_dismissal_time" time without time zone, "p_rows" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_change_attendance"("p_student_id" "uuid", "p_date" "date", "p_status" "text", "p_dismissal_time" time without time zone, "p_rows" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_check_trip_fits"("p_route_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_check_trip_fits"("p_route_id" "uuid") TO "service_role";

GRANT ALL ON FUNCTION "public"."asp_copy_vehicle_staff"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_create_plan"("p_date" "date", "p_rows" "jsonb", "p_copy_last_week" boolean) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_create_plan"("p_date" "date", "p_rows" "jsonb", "p_copy_last_week" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_delete_student"("p_student_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_delete_student"("p_student_id" "uuid") TO "service_role";

GRANT ALL ON TABLE "public"."asp_routes" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_routes" TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_edit_trip"("p_route_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_edit_trip"("p_route_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_free_seat"("p_route_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_free_seat"("p_route_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_lock_day"("p_date" "date") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_lock_day"("p_date" "date") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_prefill_driver"("p_route_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_prefill_driver"("p_route_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_reset_setting"("p_key" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_reset_setting"("p_key" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_save_attendance"("p_date" "date", "p_rows" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_save_attendance"("p_date" "date", "p_rows" "jsonb") TO "service_role";

GRANT ALL ON TABLE "public"."asp_route_exports" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_route_exports" TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_save_export"("p_route_id" "uuid", "p_fingerprint" "text", "p_filename" "text", "p_document" "jsonb", "p_override_reason" "text", "p_checked" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_save_export"("p_route_id" "uuid", "p_fingerprint" "text", "p_filename" "text", "p_document" "jsonb", "p_override_reason" "text", "p_checked" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_save_settings"("p_values" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_save_settings"("p_values" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_set_responsible"("p_stop_id" "uuid", "p_staff_id" "uuid", "p_whole_school" boolean) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_set_responsible"("p_stop_id" "uuid", "p_staff_id" "uuid", "p_whole_school" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_set_stop_order"("p_stop_id" "uuid", "p_order" "text", "p_whole_school" boolean) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_set_stop_order"("p_stop_id" "uuid", "p_order" "text", "p_whole_school" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_set_trip_label"("p_route_id" "uuid", "p_label" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_set_trip_label"("p_route_id" "uuid", "p_label" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_set_trip_notes"("p_route_id" "uuid", "p_notes" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_set_trip_notes"("p_route_id" "uuid", "p_notes" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_set_trip_staff"("p_route_id" "uuid", "p_role" "text", "p_staff_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_set_trip_staff"("p_route_id" "uuid", "p_role" "text", "p_staff_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_staff_works"("p_staff_id" "uuid", "p_date" "date") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_staff_works"("p_staff_id" "uuid", "p_date" "date") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_status_name"("p_status" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_status_name"("p_status" "text") TO "service_role";

GRANT ALL ON FUNCTION "public"."asp_stop_fits"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_today"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_today"() TO "service_role";

GRANT ALL ON FUNCTION "public"."asp_trim_drop_off_days"() TO "service_role";

GRANT ALL ON FUNCTION "public"."asp_trip_fits"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_trip_staff_follow_seats"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_trip_staff_follow_seats"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_trip_staff_follow_vehicle"() FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_trip_staff_follow_vehicle"() TO "service_role";

GRANT ALL ON FUNCTION "public"."asp_vehicle_fits"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_assign_route_school_group"("p_route_id" "uuid", "p_school_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_assign_route_school_group"("p_route_id" "uuid", "p_school_id" "uuid") TO "service_role";

GRANT ALL ON TABLE "public"."asp_route_stops" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_route_stops" TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_assign_route_student"("p_route_id" "uuid", "p_student_id" "uuid", "p_responsible_staff_id" "uuid", "p_seat_number" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_assign_route_student"("p_route_id" "uuid", "p_student_id" "uuid", "p_responsible_staff_id" "uuid", "p_seat_number" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_create_route_lane"("p_plan_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_create_route_lane"("p_plan_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_delete_route_lane"("p_route_id" "uuid", "p_confirm_nonempty" boolean) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_delete_route_lane"("p_route_id" "uuid", "p_confirm_nonempty" boolean) TO "service_role";

GRANT ALL ON TABLE "public"."asp_route_plans" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_route_plans" TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_finalize_route_plan"("p_plan_id" "uuid", "p_acknowledged_warnings" "text"[], "p_overridden_blockers" "text"[], "p_override_reason" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_finalize_route_plan"("p_plan_id" "uuid", "p_acknowledged_warnings" "text"[], "p_overridden_blockers" "text"[], "p_override_reason" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_move_route_stop"("p_stop_id" "uuid", "p_target_route_id" "uuid", "p_seat_number" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_move_route_stop"("p_stop_id" "uuid", "p_target_route_id" "uuid", "p_seat_number" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_persist_materialized_attendance_and_sync_plan"("p_date" "date", "p_rows" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_persist_materialized_attendance_and_sync_plan"("p_date" "date", "p_rows" "jsonb") TO "service_role";

GRANT ALL ON FUNCTION "public"."asp_prevent_cross_vehicle_duplicate"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_remove_route_stop"("p_stop_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_remove_route_stop"("p_stop_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_remove_staff_assignment_for_vehicle_date_role"("p_date" "date", "p_vehicle_id" "uuid", "p_role" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_remove_staff_assignment_for_vehicle_date_role"("p_date" "date", "p_vehicle_id" "uuid", "p_role" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_reopen_route_plan"("p_plan_id" "uuid", "p_reason" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_reopen_route_plan"("p_plan_id" "uuid", "p_reason" "text") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_reorder_route_stops"("p_route_id" "uuid", "p_stop_ids" "uuid"[]) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_reorder_route_stops"("p_route_id" "uuid", "p_stop_ids" "uuid"[]) TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_replace_route_plan_snapshot"("p_plan_date" "date", "p_students" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_replace_route_plan_snapshot"("p_plan_date" "date", "p_students" "jsonb") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_reposition_route_stop_seat"("p_stop_id" "uuid", "p_seat_number" integer) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_reposition_route_stop_seat"("p_stop_id" "uuid", "p_seat_number" integer) TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_require_rpc_role"("p_allow_staff" boolean) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_require_rpc_role"("p_allow_staff" boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_resequence_route_stops_internal"("p_route_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_resequence_route_stops_internal"("p_route_id" "uuid") TO "service_role";

GRANT ALL ON TABLE "public"."asp_daily_attendance" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_daily_attendance" TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_save_attendance_override_and_sync_plan"("p_student_id" "uuid", "p_date" "date", "p_status" "text", "p_effective_dismissal_time" time without time zone) FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_save_attendance_override_and_sync_plan"("p_student_id" "uuid", "p_date" "date", "p_status" "text", "p_effective_dismissal_time" time without time zone) TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_set_route_stop_responsible_staff"("p_stop_id" "uuid", "p_staff_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_set_route_stop_responsible_staff"("p_stop_id" "uuid", "p_staff_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_set_route_vehicle"("p_route_id" "uuid", "p_vehicle_id" "uuid") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_set_route_vehicle"("p_route_id" "uuid", "p_vehicle_id" "uuid") TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_sync_draft_route_plan_from_attendance"("p_date" "date") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_sync_draft_route_plan_from_attendance"("p_date" "date") TO "service_role";

GRANT ALL ON TABLE "public"."asp_staff_assignments" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_staff_assignments" TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_upsert_staff_assignment_for_vehicle_date"("p_staff_id" "uuid", "p_date" "date", "p_vehicle_id" "uuid", "p_role" "text") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_upsert_staff_assignment_for_vehicle_date"("p_staff_id" "uuid", "p_date" "date", "p_vehicle_id" "uuid", "p_role" "text") TO "service_role";

GRANT ALL ON FUNCTION "public"."asp_validate_staff_assignment"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."asp_write_rpc_audit"("p_entity_type" "text", "p_entity_id" "uuid", "p_action" "text", "p_changes" "jsonb") FROM PUBLIC;

GRANT ALL ON FUNCTION "public"."asp_write_rpc_audit"("p_entity_type" "text", "p_entity_id" "uuid", "p_action" "text", "p_changes" "jsonb") TO "service_role";

GRANT ALL ON TABLE "public"."asp_audit_events" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_audit_events" TO "service_role";

GRANT ALL ON TABLE "public"."asp_calendar_rules" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_calendar_rules" TO "service_role";

GRANT ALL ON TABLE "public"."asp_distance_cache" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_distance_cache" TO "service_role";

GRANT ALL ON TABLE "public"."asp_enrollments" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_enrollments" TO "service_role";

GRANT ALL ON TABLE "public"."asp_guardians" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_guardians" TO "service_role";

GRANT ALL ON TABLE "public"."asp_plan_changes" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_plan_changes" TO "service_role";

GRANT ALL ON TABLE "public"."asp_route_plan_students" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_route_plan_students" TO "service_role";

GRANT ALL ON TABLE "public"."asp_schools" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_schools" TO "service_role";

GRANT ALL ON TABLE "public"."asp_settings" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_settings" TO "service_role";

GRANT ALL ON TABLE "public"."asp_staff" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_staff" TO "service_role";

GRANT ALL ON TABLE "public"."asp_staff_availability" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_staff_availability" TO "service_role";

GRANT ALL ON TABLE "public"."asp_students" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_students" TO "service_role";

GRANT ALL ON TABLE "public"."asp_sync_events" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_sync_events" TO "service_role";

GRANT ALL ON TABLE "public"."asp_vehicles" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_vehicles" TO "service_role";

GRANT ALL ON TABLE "public"."asp_waitlist" TO "authenticated";

GRANT ALL ON TABLE "public"."asp_waitlist" TO "service_role";

-- Default settings (from the old 00016); the app reads these keys.
INSERT INTO "public"."asp_settings" ("key", "value") VALUES
  ('app_name', '"ASP Manager"'),
  ('default_dismissal_time', '"15:00"'),
  ('default_early_dismissal_time', '"14:00"'),
  ('timezone', '"America/Vancouver"'),
  ('route_origin_address', 'null'),
  ('route_origin_lat', 'null'),
  ('route_origin_lng', 'null')
ON CONFLICT ("key") DO NOTHING;

-- Each child is a gym member and each pick-up staff member can be a payroll staff member.
ALTER TABLE ONLY "public"."asp_students"
    ADD CONSTRAINT "asp_students_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE SET NULL;

ALTER TABLE ONLY "public"."asp_staff"
    ADD CONSTRAINT "asp_staff_staff_member_id_fkey" FOREIGN KEY ("staff_member_id") REFERENCES "public"."staff_members"("id") ON DELETE SET NULL;

-- Supabase grants new objects to signed-out visitors by default; take that back.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relname LIKE 'asp\_%' AND c.relkind IN ('r', 'v', 'm', 'p', 'S') LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', r.relname);
  END LOOP;
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname LIKE 'asp\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
  END LOOP;
END
$$;

-- The functions the app calls as the signed-in owner (each checks for an owner itself).
GRANT ALL ON FUNCTION "public"."asp_add_child"("p_student" "jsonb", "p_enrollment" "jsonb", "p_guardians" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_change_attendance"("p_student_id" "uuid", "p_date" "date", "p_status" "text", "p_dismissal_time" time without time zone, "p_rows" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_copy_vehicle_staff"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_create_plan"("p_date" "date", "p_rows" "jsonb", "p_copy_last_week" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_delete_student"("p_student_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_reset_setting"("p_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_save_attendance"("p_date" "date", "p_rows" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_save_export"("p_route_id" "uuid", "p_fingerprint" "text", "p_filename" "text", "p_document" "jsonb", "p_override_reason" "text", "p_checked" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_save_settings"("p_values" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_set_responsible"("p_stop_id" "uuid", "p_staff_id" "uuid", "p_whole_school" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_set_stop_order"("p_stop_id" "uuid", "p_order" "text", "p_whole_school" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_set_trip_label"("p_route_id" "uuid", "p_label" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_set_trip_notes"("p_route_id" "uuid", "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_set_trip_staff"("p_route_id" "uuid", "p_role" "text", "p_staff_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_stop_fits"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_trim_drop_off_days"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_trip_fits"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_vehicle_fits"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_assign_route_school_group"("p_route_id" "uuid", "p_school_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_assign_route_student"("p_route_id" "uuid", "p_student_id" "uuid", "p_responsible_staff_id" "uuid", "p_seat_number" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_create_route_lane"("p_plan_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_delete_route_lane"("p_route_id" "uuid", "p_confirm_nonempty" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_finalize_route_plan"("p_plan_id" "uuid", "p_acknowledged_warnings" "text"[], "p_overridden_blockers" "text"[], "p_override_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_move_route_stop"("p_stop_id" "uuid", "p_target_route_id" "uuid", "p_seat_number" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_persist_materialized_attendance_and_sync_plan"("p_date" "date", "p_rows" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_prevent_cross_vehicle_duplicate"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_remove_route_stop"("p_stop_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_remove_staff_assignment_for_vehicle_date_role"("p_date" "date", "p_vehicle_id" "uuid", "p_role" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_reopen_route_plan"("p_plan_id" "uuid", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_reorder_route_stops"("p_route_id" "uuid", "p_stop_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_replace_route_plan_snapshot"("p_plan_date" "date", "p_students" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_reposition_route_stop_seat"("p_stop_id" "uuid", "p_seat_number" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_save_attendance_override_and_sync_plan"("p_student_id" "uuid", "p_date" "date", "p_status" "text", "p_effective_dismissal_time" time without time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_set_route_stop_responsible_staff"("p_stop_id" "uuid", "p_staff_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_set_route_vehicle"("p_route_id" "uuid", "p_vehicle_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_upsert_staff_assignment_for_vehicle_date"("p_staff_id" "uuid", "p_date" "date", "p_vehicle_id" "uuid", "p_role" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."asp_validate_staff_assignment"() TO "authenticated";

RESET check_function_bodies;
