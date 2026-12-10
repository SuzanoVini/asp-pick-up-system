-- A route is one trip. Its driver and helper belong to the trip, so a vehicle can make several trips
-- with different people, and one person can drive more than once.
ALTER TABLE asp_routes
  ADD COLUMN driver_staff_id uuid REFERENCES asp_staff(id) ON DELETE SET NULL,
  ADD COLUMN helper_staff_id uuid REFERENCES asp_staff(id) ON DELETE SET NULL,
  ADD COLUMN trip_label text,
  -- Printed in the notes space under the seats.
  ADD COLUMN trip_notes text;

UPDATE asp_routes route SET driver_staff_id = assignment.staff_id
FROM asp_staff_assignments assignment
WHERE assignment.date = route.date AND assignment.vehicle_id = route.vehicle_id
  AND assignment.role = 'driver';
UPDATE asp_routes route SET helper_staff_id = assignment.staff_id
FROM asp_staff_assignments assignment
WHERE assignment.date = route.date AND assignment.vehicle_id = route.vehicle_id
  AND assignment.role = 'helper';

-- Until it is replaced, the previous version of the app still sets staff by vehicle and date.
-- Copy that onto the trips, so both versions show the same people.
CREATE FUNCTION public.asp_copy_vehicle_staff()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row asp_staff_assignments%ROWTYPE := COALESCE(NEW, OLD);
  v_staff uuid := CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW.staff_id END;
BEGIN
  UPDATE asp_routes SET
    driver_staff_id = CASE WHEN v_row.role = 'driver' THEN v_staff ELSE driver_staff_id END,
    helper_staff_id = CASE WHEN v_row.role = 'helper' THEN v_staff ELSE helper_staff_id END
  WHERE date = v_row.date AND vehicle_id = v_row.vehicle_id AND status <> 'completed';
  RETURN NULL;
END;
$$;

CREATE TRIGGER copy_vehicle_staff
  AFTER INSERT OR UPDATE OR DELETE ON asp_staff_assignments
  FOR EACH ROW EXECUTE FUNCTION public.asp_copy_vehicle_staff();

-- Typed by the owner: a number shared by a school, or words such as "2nd route".
ALTER TABLE asp_route_stops ADD COLUMN stop_order text;

-- The weekdays someone normally works. A row in asp_staff_availability is the exception for one date.
ALTER TABLE asp_staff
  ADD COLUMN standing_days text[] NOT NULL DEFAULT '{Mon,Tue,Wed,Thu,Fri}'
    CHECK (standing_days <@ ARRAY['Mon','Tue','Wed','Thu','Fri']),
  DROP CONSTRAINT asp_staff_capabilities_check,
  ADD CONSTRAINT asp_staff_has_a_role CHECK (cardinality(capabilities) >= 1);

ALTER TABLE asp_vehicles
  ADD COLUMN is_walking boolean NOT NULL DEFAULT false,
  ADD COLUMN is_automatic boolean NOT NULL DEFAULT true,
  ADD COLUMN sort_order integer NOT NULL DEFAULT 0,
  ADD COLUMN default_driver_id uuid REFERENCES asp_staff(id) ON DELETE SET NULL,
  ADD COLUMN default_helper_id uuid REFERENCES asp_staff(id) ON DELETE SET NULL;

COMMENT ON COLUMN asp_vehicles.is_automatic IS 'Whether each new day starts with a trip for it.';

CREATE FUNCTION public.asp_staff_works(p_staff_id uuid, p_date date)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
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
REVOKE ALL ON FUNCTION public.asp_staff_works(uuid, date) FROM PUBLIC, anon, authenticated;

-- Locks a trip's day, then the trip. Fails unless the caller is an owner and the trip can be edited.
CREATE FUNCTION public.asp_edit_trip(p_route_id uuid)
RETURNS asp_routes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_route asp_routes%ROWTYPE;
BEGIN
  PERFORM public.require_rpc_role();
  PERFORM public.asp_lock_day(date) FROM asp_routes WHERE id = p_route_id;
  SELECT route.* INTO v_route
  FROM asp_routes route JOIN asp_route_plans plan ON plan.id = route.plan_id
  WHERE route.id = p_route_id AND plan.status = 'draft' AND route.status <> 'completed'
  FOR UPDATE OF route;
  IF NOT FOUND THEN RAISE EXCEPTION 'Route is not editable'; END IF;
  RETURN v_route;
END;
$$;
REVOKE ALL ON FUNCTION public.asp_edit_trip(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.asp_set_trip_staff(p_route_id uuid, p_role text, p_staff_id uuid)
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
      updated_by = auth.uid() WHERE id = p_route_id;
  ELSE
    UPDATE asp_routes SET helper_staff_id = p_staff_id, helper_name_snapshot = v_name,
      updated_by = auth.uid() WHERE id = p_route_id;
  END IF;
  PERFORM public.write_rpc_audit('route', p_route_id, 'update',
    jsonb_build_object('role', p_role, 'staff_id', p_staff_id));
END;
$$;

CREATE FUNCTION public.asp_set_trip_label(p_route_id uuid, p_label text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.asp_edit_trip(p_route_id);
  UPDATE asp_routes SET trip_label = NULLIF(trim(p_label), ''), updated_by = auth.uid()
  WHERE id = p_route_id;
  PERFORM public.write_rpc_audit('route', p_route_id, 'update',
    jsonb_build_object('trip_label', p_label));
END;
$$;

CREATE FUNCTION public.asp_set_trip_notes(p_route_id uuid, p_notes text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.asp_edit_trip(p_route_id);
  -- One paragraph of at most 300 characters, so the notes always fit on the page.
  UPDATE asp_routes
  SET trip_notes = NULLIF(left(trim(regexp_replace(p_notes, '\s+', ' ', 'g')), 300), ''),
    updated_by = auth.uid()
  WHERE id = p_route_id;
  PERFORM public.write_rpc_audit('route', p_route_id, 'update',
    jsonb_build_object('trip_notes', p_notes));
END;
$$;

REVOKE ALL ON FUNCTION public.asp_set_trip_notes(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.asp_set_trip_notes(uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.asp_set_trip_staff(uuid, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.asp_set_trip_label(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.asp_set_trip_staff(uuid, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.asp_set_trip_label(uuid, text) TO authenticated;
