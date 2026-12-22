-- Waitlist positions an owner can change by hand, and a daily limit on Google Maps requests.

ALTER TABLE public.asp_waitlist
  ADD COLUMN IF NOT EXISTS manual_position integer CHECK (manual_position >= 1);

-- When a family leaves the waiting list, families held at a lower place by hand move up one, like
-- everyone else. The place it leaves from is its manual_position: the app writes the current place
-- there first, for an entry that wasn't moved by hand.
CREATE OR REPLACE FUNCTION public.asp_waitlist_close_gap() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_place integer := CASE WHEN TG_OP = 'DELETE' THEN OLD.manual_position ELSE NEW.manual_position END;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('asp_waitlist_order'));
  UPDATE asp_waitlist SET manual_position = manual_position - 1
  WHERE status = 'waiting' AND manual_position > v_place AND id <> OLD.id;
  IF TG_OP = 'UPDATE' THEN
    UPDATE asp_waitlist SET manual_position = NULL WHERE id = OLD.id;
  END IF;
  RETURN NULL;
END;
$$;
CREATE OR REPLACE TRIGGER asp_waitlist_left AFTER UPDATE OF status ON public.asp_waitlist
  FOR EACH ROW WHEN (OLD.status = 'waiting' AND NEW.status <> 'waiting'
    AND NEW.manual_position IS NOT NULL)
  EXECUTE FUNCTION public.asp_waitlist_close_gap();
CREATE OR REPLACE TRIGGER asp_waitlist_removed AFTER DELETE ON public.asp_waitlist
  FOR EACH ROW WHEN (OLD.status = 'waiting' AND OLD.manual_position IS NOT NULL)
  EXECUTE FUNCTION public.asp_waitlist_close_gap();
REVOKE ALL ON FUNCTION public.asp_waitlist_close_gap() FROM PUBLIC, anon, authenticated;

-- Moves a waiting family from one place to another. Families held in place by hand shift around it,
-- as in any list. `p_seen` is the waiting list the places were read from (each family's id and the
-- place it is held at, or null): false when it has changed since, so nothing moves by a stale number.
CREATE OR REPLACE FUNCTION public.asp_move_on_waitlist(
  p_id uuid, p_from integer, p_to integer, p_seen jsonb
) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  PERFORM public.asp_require_rpc_role();
  PERFORM pg_advisory_xact_lock(hashtext('asp_waitlist_order'));
  PERFORM 1 FROM asp_waitlist WHERE status = 'waiting' ORDER BY id FOR UPDATE;
  IF NOT COALESCE(p_seen ? p_id::text, false) OR p_seen IS DISTINCT FROM (
    SELECT jsonb_object_agg(id, manual_position) FROM asp_waitlist WHERE status = 'waiting'
  ) THEN
    RETURN false;
  END IF;
  -- Out of its old place, then into the new one.
  UPDATE asp_waitlist SET manual_position = manual_position - 1
  WHERE status = 'waiting' AND id <> p_id AND manual_position > p_from;
  UPDATE asp_waitlist SET manual_position = manual_position + 1
  WHERE status = 'waiting' AND id <> p_id AND manual_position >= p_to;
  UPDATE asp_waitlist SET manual_position = p_to, updated_by = auth.uid() WHERE id = p_id;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.asp_move_on_waitlist(uuid, integer, integer, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asp_move_on_waitlist(uuid, integer, integer, jsonb)
  TO authenticated, service_role;

-- Google Maps requests made each day, per service.
CREATE TABLE IF NOT EXISTS public.asp_map_calls (
  day date NOT NULL,
  service text NOT NULL CHECK (service IN ('routes', 'geocoding')),
  calls integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, service)
);
ALTER TABLE public.asp_map_calls ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner_read_map_calls" ON public.asp_map_calls FOR SELECT USING (public.is_owner());
REVOKE ALL ON TABLE public.asp_map_calls FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.asp_map_calls TO authenticated;
GRANT ALL ON TABLE public.asp_map_calls TO service_role;

-- Takes one request from today's allowance; false when it is used up. Never more than 100 a day per
-- service, whatever the setting says: that is what Google's free key allows. Google's day starts at
-- midnight Pacific time.
CREATE OR REPLACE FUNCTION public.asp_take_map_call(p_service text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_limit integer;
BEGIN
  PERFORM public.asp_require_rpc_role();
  SELECT CASE WHEN jsonb_typeof(value) = 'number' THEN (value #>> '{}')::numeric::integer END
    INTO v_limit FROM asp_settings WHERE key = 'map_daily_limit';
  v_limit := LEAST(100, GREATEST(0, COALESCE(v_limit, 100)));
  IF v_limit = 0 THEN
    RETURN false;
  END IF;
  INSERT INTO asp_map_calls AS used (day, service, calls)
  VALUES ((now() AT TIME ZONE 'America/Los_Angeles')::date, p_service, 1)
  ON CONFLICT (day, service) DO UPDATE SET calls = used.calls + 1 WHERE used.calls < v_limit;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.asp_take_map_call(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.asp_take_map_call(text) TO authenticated, service_role;
