-- Every exported PDF, saved as what it printed, so it can be printed again exactly the same.
CREATE TABLE asp_route_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id uuid NOT NULL REFERENCES asp_routes(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  -- Identifies the content, so exporting an unchanged trip again keeps its version.
  fingerprint text NOT NULL,
  filename text NOT NULL,
  document jsonb NOT NULL,
  -- Why the safety checks were overridden, if they were.
  override_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  UNIQUE (route_id, version)
);
ALTER TABLE asp_route_exports ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner_full_route_exports" ON asp_route_exports FOR ALL
  USING (public.auth_role() = 'owner');

-- Saves a trip's export, or returns the latest one when nothing in it changed.
CREATE FUNCTION public.asp_save_export(
  p_route_id uuid,
  p_fingerprint text,
  p_filename text,
  p_document jsonb,
  p_override_reason text
)
RETURNS asp_route_exports
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_export asp_route_exports%ROWTYPE;
BEGIN
  PERFORM public.require_rpc_role();
  PERFORM 1 FROM asp_routes WHERE id = p_route_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Route not found'; END IF;
  SELECT * INTO v_export FROM asp_route_exports
  WHERE route_id = p_route_id ORDER BY version DESC LIMIT 1;
  IF FOUND AND v_export.fingerprint = p_fingerprint THEN
    RETURN v_export;
  END IF;

  INSERT INTO asp_route_exports(route_id, version, fingerprint, filename, document,
    override_reason, created_by)
  VALUES (p_route_id, COALESCE(v_export.version, 0) + 1, p_fingerprint, p_filename,
    jsonb_set(p_document, '{version}', to_jsonb(COALESCE(v_export.version, 0) + 1)),
    NULLIF(trim(p_override_reason), ''), auth.uid())
  RETURNING * INTO v_export;
  UPDATE asp_routes SET exported_at = now(), exported_by = auth.uid() WHERE id = p_route_id;
  PERFORM public.write_rpc_audit('route', p_route_id, 'update', jsonb_build_object(
    'exported_version', v_export.version, 'override_reason', v_export.override_reason));
  RETURN v_export;
END;
$$;
REVOKE ALL ON FUNCTION public.asp_save_export(uuid, text, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.asp_save_export(uuid, text, text, jsonb, text) TO authenticated;
