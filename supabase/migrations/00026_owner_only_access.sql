-- The pickup app is for owners only: staff receive routes as PDFs and never sign in.

DROP POLICY IF EXISTS "staff_read_schools" ON asp_schools;
DROP POLICY IF EXISTS "staff_read_staff_availability" ON asp_staff_availability;
DROP POLICY IF EXISTS "staff_read_staff_assignments" ON asp_staff_assignments;
DROP POLICY IF EXISTS "staff_read_attendance" ON asp_daily_attendance;
DROP POLICY IF EXISTS "staff_read_route_stops" ON asp_route_stops;
DROP POLICY IF EXISTS "staff_read_route_plans" ON asp_route_plans;
DROP POLICY IF EXISTS "staff_read_route_plan_students" ON asp_route_plan_students;

DROP VIEW IF EXISTS asp_students_staff_view;
DROP VIEW IF EXISTS asp_vehicles_staff_view;
DROP VIEW IF EXISTS asp_staff_staff_view;
DROP VIEW IF EXISTS asp_routes_staff_view;

-- Every RPC passes through this check. The parameter stays so existing callers
-- keep working, but it no longer lets staff in.
CREATE OR REPLACE FUNCTION public.require_rpc_role(p_allow_staff boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.auth_role() IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
END;
$$;
