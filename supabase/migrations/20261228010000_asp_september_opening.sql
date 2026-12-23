-- Opening a school year: vans with dates, sheets that start from the week an owner chose, and what a
-- school still has to be asked.

-- A van bought, sold or given other seats later on. Today's routes use today's seats.
ALTER TABLE public.asp_vehicles
  ADD COLUMN in_use_from date,
  ADD COLUMN in_use_until date,       -- the last day it runs
  ADD COLUMN seats_change_on date,    -- from this day it has the next seats
  ADD COLUMN next_kids_seats integer CHECK (next_kids_seats > 0),
  ADD COLUMN next_booster_seats integer CHECK (next_booster_seats >= 0),
  ADD CONSTRAINT asp_vehicles_in_use_in_order CHECK (in_use_until >= in_use_from),
  ADD CONSTRAINT asp_vehicles_next_seats
    CHECK (num_nonnulls(seats_change_on, next_kids_seats, next_booster_seats) IN (0, 3));

-- An owner checked, and the school has no days off of its own that year.
ALTER TABLE public.asp_school_year_schools ADD COLUMN no_days_off boolean NOT NULL DEFAULT false;

-- The vans as they are on a date: its seats, and active only while in use.
CREATE FUNCTION public.asp_vehicles_on(p_date date) RETURNS SETOF public.asp_vehicles
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT (jsonb_populate_record(vehicle, jsonb_build_object(
    'is_active', vehicle.is_active AND p_date >= COALESCE(vehicle.in_use_from, p_date)
      AND p_date <= COALESCE(vehicle.in_use_until, p_date),
    'kids_seats', CASE WHEN p_date >= vehicle.seats_change_on THEN vehicle.next_kids_seats
      ELSE vehicle.kids_seats END,
    'booster_seats', CASE WHEN p_date >= vehicle.seats_change_on THEN vehicle.next_booster_seats
      ELSE vehicle.booster_seats END))).*
  FROM asp_vehicles vehicle;
$$;

CREATE OR REPLACE FUNCTION public.asp_check_trip_fits(p_route_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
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
  PERFORM 1 FROM asp_vehicles WHERE id = v_route.vehicle_id FOR SHARE;
  SELECT kids_seats INTO v_seats FROM asp_vehicles_on(v_route.date) WHERE id = v_route.vehicle_id;
  IF v_highest > v_seats THEN
    RAISE EXCEPTION '% has only % seats for children', v_route.vehicle_name_snapshot, v_seats;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.asp_free_seat(p_route_id uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT MIN(seat)
  FROM asp_routes route
  JOIN LATERAL asp_vehicles_on(route.date) vehicle ON vehicle.id = route.vehicle_id,
  generate_series(1, vehicle.kids_seats) seat
  WHERE route.id = p_route_id AND NOT EXISTS (
    SELECT 1 FROM asp_route_stops stop WHERE stop.route_id = route.id AND stop.seat_number = seat
  );
$$;

CREATE OR REPLACE FUNCTION public.asp_vehicle_fits() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_date date;
  v_seats integer;
BEGIN
  SELECT route.date, vehicle.kids_seats INTO v_date, v_seats
  FROM asp_routes route JOIN asp_route_stops stop ON stop.route_id = route.id
  JOIN LATERAL asp_vehicles_on(route.date) vehicle ON vehicle.id = route.vehicle_id
  WHERE route.vehicle_id = NEW.id AND route.date >= asp_today()
    AND stop.seat_number > vehicle.kids_seats
  ORDER BY route.date LIMIT 1;
  IF v_date IS NOT NULL THEN
    RAISE EXCEPTION 'On %, % has a child in a seat above number %. Move them first.',
      to_char(v_date, 'FMMonth FMDD'), NEW.name, v_seats;
  END IF;
  SELECT MIN(route.date) INTO v_date
  FROM asp_routes route JOIN asp_route_stops stop ON stop.route_id = route.id
  WHERE route.vehicle_id = NEW.id AND route.date >= asp_today()
    AND (route.date < NEW.in_use_from OR route.date > NEW.in_use_until);
  IF v_date IS NOT NULL THEN
    RAISE EXCEPTION 'On %, % has children on it. Move them first.',
      to_char(v_date, 'FMMonth FMDD'), NEW.name;
  END IF;
  RETURN NULL;
END;
$$;
CREATE OR REPLACE TRIGGER vehicle_fits AFTER UPDATE OF kids_seats, in_use_from, in_use_until,
    seats_change_on, next_kids_seats ON public.asp_vehicles
  FOR EACH ROW EXECUTE FUNCTION public.asp_vehicle_fits();

-- How much an earlier sheet says about a date: one of the same school year most, then one of the week
-- chosen for that year to start from, then any other.
CREATE FUNCTION public.asp_sheet_rank(p_sheet date, p_date date) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT COALESCE((SELECT CASE WHEN p_sheet >= starts_on THEN 2
      WHEN date_trunc('week', p_sheet) = date_trunc('week', base_week) THEN 1 END
    FROM asp_school_years WHERE p_date BETWEEN starts_on AND ends_on), 0);
$$;

CREATE OR REPLACE FUNCTION pg_temp.patch(p_function regproc, p_old text, p_new text) RETURNS void
    LANGUAGE plpgsql AS $$
DECLARE
  v_body text := pg_get_functiondef(p_function);
BEGIN
  IF position(p_old IN v_body) = 0 THEN RAISE EXCEPTION '% has no "%"', p_function, p_old; END IF;
  EXECUTE replace(v_body, p_old, p_new);
END;
$$;
SELECT pg_temp.patch('public.asp_carry_over', $old$SELECT plan.id INTO v_source FROM asp_route_plans plan
  WHERE plan.plan_date < p_date
    AND extract(isodow FROM plan.plan_date) = extract(isodow FROM p_date)
    AND EXISTS (SELECT 1 FROM asp_routes WHERE plan_id = plan.id)
  ORDER BY plan.plan_date DESC LIMIT 1;$old$, $new$SELECT plan.id INTO v_source FROM asp_route_plans plan
  WHERE plan.plan_date < p_date
    AND extract(isodow FROM plan.plan_date) = extract(isodow FROM p_date)
    AND EXISTS (SELECT 1 FROM asp_routes WHERE plan_id = plan.id)
  ORDER BY asp_sheet_rank(plan.plan_date, p_date) DESC, plan.plan_date DESC LIMIT 1;$new$);
SELECT pg_temp.patch('public.asp_carry_over', 'JOIN asp_vehicles vehicle',
  'JOIN asp_vehicles_on(p_date) vehicle');
-- Seats come from the same sheets; and a child at another school now rides elsewhere.
SELECT pg_temp.patch('public.asp_carry_over', 'trips.vehicle_id, trips.trip, trips.date',
  'trips.vehicle_id, trips.trip, trips.date, stop.school_id,
      asp_sheet_rank(trips.date, p_date) AS rank');
SELECT pg_temp.patch('public.asp_carry_over', 'ORDER BY stop.student_id, trips.date DESC',
  'ORDER BY stop.student_id, rank DESC, trips.date DESC');
SELECT pg_temp.patch('public.asp_carry_over', 'last_seats.seat_number, last_seats.date DESC',
  'last_seats.seat_number, last_seats.rank DESC, last_seats.date DESC');
SELECT pg_temp.patch('public.asp_carry_over', 'AND coming.student_id = last_seats.student_id',
  'AND coming.student_id = last_seats.student_id AND coming.school_id = last_seats.school_id');
SELECT pg_temp.patch('public.asp_create_plan', 'FROM asp_vehicles vehicle',
  'FROM asp_vehicles_on(p_date) vehicle');
SELECT pg_temp.patch('public.asp_set_route_vehicle', 'FROM asp_vehicles WHERE',
  'FROM asp_vehicles_on(v_route.date) WHERE');

-- A school's service can be chosen before the year is started: its times are still copied then.
SELECT pg_temp.patch('public.asp_start_year', 'FROM asp_school_year_schools WHERE school_year_id = v_before.id
  ON CONFLICT DO NOTHING;', 'FROM asp_school_year_schools WHERE school_year_id = v_before.id
  ON CONFLICT (school_year_id, school_id) DO UPDATE SET
    standard_dismissal_time = EXCLUDED.standard_dismissal_time,
    early_dismissal_time = EXCLUDED.early_dismissal_time,
    weekday_dismissal_times = EXCLUDED.weekday_dismissal_times
  WHERE asp_school_year_schools.confirmed_on IS NULL;');

REVOKE ALL ON FUNCTION public.asp_vehicles_on(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_sheet_rank(date, date) FROM PUBLIC, anon, authenticated;
