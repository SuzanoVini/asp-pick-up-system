-- A waitlist for each school year. A family still waiting when a year ends moves on to the next one's
-- list, places are counted in each list by itself, and two offers can't both take the last seat.

-- Moved here from a list that ended: worth asking whether they still want a place.
ALTER TABLE public.asp_waitlist ADD COLUMN carried_over boolean NOT NULL DEFAULT false;

CREATE FUNCTION public.asp_carry_waitlist() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_year uuid := asp_current_year();
BEGIN
  IF v_year IS NULL OR NOT EXISTS (SELECT 1 FROM asp_waitlist entry
      JOIN asp_school_years over ON over.id = entry.school_year_id
      WHERE entry.status IN ('waiting', 'offered') AND over.ends_on < asp_today()) THEN
    RETURN;
  END IF;
  -- Asked for both years, or enrolled in the new one already: that answer is the one that counts.
  UPDATE asp_waitlist entry SET status = 'declined', manual_position = NULL
  FROM asp_school_years over
  WHERE over.id = entry.school_year_id AND over.ends_on < asp_today()
    AND entry.status IN ('waiting', 'offered')
    AND (EXISTS (SELECT 1 FROM asp_waitlist other WHERE other.school_year_id = v_year
        AND (other.request_id = entry.request_id OR other.student_id = entry.student_id))
      OR EXISTS (SELECT 1 FROM asp_enrollments enrollment WHERE enrollment.school_year_id = v_year
        AND enrollment.student_id = entry.student_id));
  UPDATE asp_waitlist entry SET school_year_id = v_year, status = 'waiting', carried_over = true,
    manual_position = NULL, offered_on = NULL, offered_days = NULL, reply_by = NULL, start_on = NULL,
    wanted_days = NULL
  FROM asp_school_years over
  WHERE over.id = entry.school_year_id AND over.ends_on < asp_today()
    AND entry.status IN ('waiting', 'offered');
END;
$$;

CREATE OR REPLACE FUNCTION public.asp_refresh_statuses() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM asp_require_rpc_role();
  PERFORM asp_refresh_student_status();
  PERFORM asp_carry_waitlist();
END;
$$;

-- Places are counted within one year's list.
CREATE OR REPLACE FUNCTION public.asp_waitlist_close_gap() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_place integer := CASE WHEN TG_OP = 'DELETE' THEN OLD.manual_position ELSE NEW.manual_position END;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('asp_waitlist_order'));
  UPDATE asp_waitlist SET manual_position = manual_position - 1
  WHERE status = 'waiting' AND manual_position > v_place AND id <> OLD.id
    AND school_year_id = OLD.school_year_id;
  IF TG_OP = 'UPDATE' THEN
    UPDATE asp_waitlist SET manual_position = NULL WHERE id = OLD.id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.asp_move_on_waitlist(
  p_id uuid, p_from integer, p_to integer, p_seen jsonb
) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_year uuid := (SELECT school_year_id FROM asp_waitlist WHERE id = p_id);
BEGIN
  PERFORM public.asp_require_rpc_role();
  PERFORM pg_advisory_xact_lock(hashtext('asp_waitlist_order'));
  PERFORM 1 FROM asp_waitlist WHERE status = 'waiting' AND school_year_id = v_year
    ORDER BY id FOR UPDATE;
  IF NOT COALESCE(p_seen ? p_id::text, false) OR p_seen IS DISTINCT FROM (
    SELECT jsonb_object_agg(id, manual_position) FROM asp_waitlist
    WHERE status = 'waiting' AND school_year_id = v_year
  ) THEN
    RETURN false;
  END IF;
  -- Out of its old place, then into the new one.
  UPDATE asp_waitlist SET manual_position = manual_position - 1
  WHERE status = 'waiting' AND school_year_id = v_year AND id <> p_id AND manual_position > p_from;
  UPDATE asp_waitlist SET manual_position = manual_position + 1
  WHERE status = 'waiting' AND school_year_id = v_year AND id <> p_id AND manual_position >= p_to;
  UPDATE asp_waitlist SET manual_position = p_to, updated_by = auth.uid() WHERE id = p_id;
  RETURN true;
END;
$$;

-- What a year's seats rest on. Read before working out who fits, and checked again when offering.
CREATE FUNCTION public.asp_seats_stamp(p_year_id uuid) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM asp_require_rpc_role();
  RETURN concat_ws(' ',
    (SELECT concat_ws(' ', count(*), max(updated_at)) FROM asp_enrollments
      WHERE school_year_id = p_year_id),
    (SELECT concat_ws(' ', count(*), max(updated_at)) FROM asp_waitlist
      WHERE school_year_id = p_year_id),
    (SELECT concat_ws(' ', count(*), max(updated_at)) FROM asp_vehicles),
    (SELECT max(updated_at) FROM asp_schools),
    (SELECT max(updated_at) FROM asp_school_year_schools WHERE school_year_id = p_year_id),
    (SELECT max(updated_at) FROM asp_school_years WHERE id = p_year_id),
    (SELECT max(updated_at) FROM asp_settings),
    (SELECT concat_ws(' ', count(*), max(updated_at)) FROM asp_routes),
    (SELECT concat_ws(' ', count(*), max(updated_at)) FROM asp_route_stops));
END;
$$;

-- Offers a place on some or all of the days asked for. False when a seat was given, taken or freed
-- since the answer was worked out: one offer at a time, each seeing the one before. p_place is its
-- place in line, so the families held by hand below it move up.
CREATE FUNCTION public.asp_offer_place(
  p_id uuid, p_days text[], p_reply_by date, p_stamp text, p_place integer DEFAULT NULL
) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_entry asp_waitlist%ROWTYPE;
BEGIN
  PERFORM asp_require_rpc_role();
  SELECT * INTO v_entry FROM asp_waitlist WHERE id = p_id;
  PERFORM asp_require_open_year(v_entry.school_year_id);
  PERFORM 1 FROM asp_school_years WHERE id = v_entry.school_year_id FOR UPDATE;
  IF asp_seats_stamp(v_entry.school_year_id) IS DISTINCT FROM p_stamp THEN RETURN false; END IF;
  SELECT * INTO v_entry FROM asp_waitlist WHERE id = p_id FOR UPDATE;
  IF v_entry.status IS DISTINCT FROM 'waiting' THEN RETURN false; END IF;
  IF COALESCE(cardinality(p_days), 0) = 0 OR NOT p_days <@ COALESCE(v_entry.intended_days, p_days) THEN
    RAISE EXCEPTION 'Choose days they asked for';
  END IF;
  UPDATE asp_waitlist SET status = 'offered', offered_on = asp_today(), reply_by = p_reply_by,
    offered_days = CASE WHEN v_entry.intended_days <@ p_days THEN NULL ELSE p_days END,
    manual_position = COALESCE(p_place, manual_position), updated_by = auth.uid()
  WHERE id = p_id;
  RETURN true;
END;
$$;

-- Accepts an enrolled child's request, on the same terms: false when the seats changed meanwhile.
CREATE FUNCTION public.asp_accept_place(
  p_id uuid, p_days text[], p_from date, p_stamp text, p_place integer DEFAULT NULL
) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_entry asp_waitlist%ROWTYPE;
BEGIN
  PERFORM asp_require_rpc_role();
  SELECT * INTO v_entry FROM asp_waitlist WHERE id = p_id;
  PERFORM asp_require_open_year(v_entry.school_year_id);
  PERFORM 1 FROM asp_school_years WHERE id = v_entry.school_year_id FOR UPDATE;
  IF asp_seats_stamp(v_entry.school_year_id) IS DISTINCT FROM p_stamp THEN RETURN false; END IF;
  UPDATE asp_waitlist SET manual_position = COALESCE(p_place, manual_position)
  WHERE id = p_id AND status = 'waiting';
  PERFORM asp_accept_request(p_id, p_days, p_from);
  -- Some days still wait: it keeps the place it had.
  UPDATE asp_waitlist SET manual_position = v_entry.manual_position
  WHERE id = p_id AND status = 'waiting';
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.asp_carry_waitlist() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_seats_stamp(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_offer_place(uuid, text[], date, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_accept_place(uuid, text[], date, text, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asp_accept_place(uuid, text[], date, text, integer)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asp_seats_stamp(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.asp_offer_place(uuid, text[], date, text, integer) TO authenticated, service_role;
