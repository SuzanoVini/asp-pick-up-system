-- The gym's cancellation alerts, cut down to the part the pick-up section changes. Standalone only:
-- never synced into the gym app.
CREATE OR REPLACE FUNCTION public.cancellation_alerts() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO ''
    AS $$
  SELECT jsonb_build_object('needs_details', (
    SELECT coalesce(jsonb_agg(c.id ORDER BY c.date), '[]') FROM public.cancellations c
      WHERE c.details_done_at IS NULL AND c.undone_on IS NULL AND c.source = 'cron'))
$$;
REVOKE ALL ON FUNCTION public.cancellation_alerts() FROM PUBLIC, anon, authenticated;
