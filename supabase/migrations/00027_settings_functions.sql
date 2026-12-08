-- Settings were saved as JSON inside JSON, so a time read back with extra quotes.
UPDATE asp_settings SET value = (value #>> '{}')::jsonb
WHERE jsonb_typeof(value) = 'string'
  AND (
    (key IN ('app_name', 'timezone', 'default_dismissal_time', 'default_early_dismissal_time',
             'route_origin_address') AND value #>> '{}' ~ '^".*"$')
    OR (key LIKE 'route\_origin\_%' AND value #>> '{}' = 'null')
    OR (key IN ('route_origin_lat', 'route_origin_lng') AND value #>> '{}' ~ '^-?\d+(\.\d+)?$')
  );

-- Audit events need a uuid, and a setting has only a key.
CREATE FUNCTION public.asp_audit_setting(p_key text, p_action text, p_changes jsonb)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.write_rpc_audit('setting', md5('asp_settings:' || p_key)::uuid, p_action,
    p_changes || jsonb_build_object('key', p_key));
$$;

CREATE FUNCTION public.asp_save_settings(p_values jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key text;
  v_value jsonb;
  v_old jsonb;
BEGIN
  PERFORM public.require_rpc_role();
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

-- A setting without a saved value uses the app's default.
CREATE FUNCTION public.asp_reset_setting(p_key text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old jsonb;
BEGIN
  PERFORM public.require_rpc_role();
  DELETE FROM asp_settings WHERE key = p_key RETURNING value INTO v_old;
  IF FOUND THEN
    PERFORM public.asp_audit_setting(p_key, 'delete', jsonb_build_object('from', v_old));
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.asp_audit_setting(text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.asp_save_settings(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.asp_reset_setting(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.asp_save_settings(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.asp_reset_setting(text) TO authenticated;
